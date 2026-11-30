import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { getStaleness } from './check.ts';
import { credentialProblem } from './ci.ts';
import type { FileChange } from './git.ts';
import { isInside, type DocOwner, type Manifest } from './manifest.ts';
import { parseMarkdown } from './markdown.ts';
import type { Repo } from './repo.ts';
import {
  computeSourceSet,
  describeSourceSet,
  type DescribedEntry
} from './source-set.ts';

// What the regen command is told to do. The script decides the mode, the
// model only writes.
//   scratch: write every doc whole
//   update: edit only what the source diff since `since` affects
//   fresh: nothing to do
export interface RegenPlan {
  // Update mode only: the source files changed since `since`, sorted
  changed: FileChange[] | null;
  docs: { exists: boolean; owner: DocOwner; path: string }[];
  id: string;
  mode: 'fresh' | 'scratch' | 'update';
  prompts: string[];
  reason: string;
  since: string | null;
  // A file hashed in parts matters only for the symbols it lists
  sources: DescribedEntry[];
}

// Model and tools of the headless run, shared by local runs and CI (#7)
export interface RegenConfig {
  allowedTools: string[];
  model: string;
  // Environment variable that overrides the model, a repo variable in CI
  modelEnv: string;
}

export const REGEN_CONFIG_PATH = 'tools/doc-staleness/regen.json';

// listChanges is called only in update mode, with the verified commit
export function regenPlan(
  repo: Repo,
  manifest: Manifest,
  listChanges: (since: string) => FileChange[]
): RegenPlan {
  const staleness = getStaleness(repo, manifest);

  if (staleness.error) {
    throw new Error(staleness.error);
  }

  const sourceSet = computeSourceSet(repo, manifest);
  const base = {
    changed: null,
    docs: manifest.docs.map(({ owner, path }) => ({
      exists: repo.fileExists(path),
      owner,
      path
    })),
    id: manifest.id,
    prompts: manifest.prompts,
    since: manifest.recorded.verifiedCommit,
    sources: describeSourceSet(sourceSet)
  };

  // A prompt change can affect any line, so it rewrites the docs whole
  if (staleness.neverRecorded) {
    return { ...base, mode: 'scratch', reason: 'never recorded' };
  }

  if (staleness.promptsChanged) {
    return {
      ...base,
      mode: 'scratch',
      reason: 'regen prompt or doc rules changed'
    };
  }

  if (!staleness.sourcesChanged) {
    return { ...base, mode: 'fresh', reason: 'docs are fresh' };
  }

  // An update edits rows in place, so it needs every doc to edit
  const missing = base.docs.find(({ exists }) => !exists);

  if (missing) {
    return { ...base, mode: 'scratch', reason: `${missing.path} is missing` };
  }

  // A deleted file is no longer in the source set, so it counts when the
  // manifest's root or includes held it
  const isTracked = (file: string) =>
    !manifest.exclude.some((path) => isInside(file, path)) &&
    [manifest.root, ...manifest.include].some((path) => isInside(file, path));
  const changed = listChanges(base.since!)
    .filter(({ file, status }) =>
      status === 'deleted' ? isTracked(file) : sourceSet.has(file)
    )
    .sort((a, b) => a.file.localeCompare(b.file));

  return { ...base, changed, mode: 'update', reason: 'source set changed' };
}

const ROW_ID = /^[A-Z]+-\d+$/;

// Table row IDs such as ACT-03. A retired row keeps its ID.
function rowIds(markdown: string) {
  return parseMarkdown(markdown)
    .rows.map(({ cells }) => cells[0]?.text.replace(/[*_]/g, '').trim() ?? '')
    .filter((id) => ROW_ID.test(id));
}

export function loadRegenConfig(repoRoot: string): RegenConfig {
  return JSON.parse(readFileSync(join(repoRoot, REGEN_CONFIG_PATH), 'utf8'));
}

// A regen is two headless runs: the write pass writes the docs, then the
// verify pass checks them against the code and fixes them. The script starts
// the second run, so the model cannot skip it.
export type Pass = 'verify' | 'write';

const PASS_COMMANDS: Record<Pass, string> = {
  verify: '/verify-docs',
  write: '/regen-docs'
};

// The run may read anything but write only the docs of this manifest. The
// verify pass edits what the write pass wrote, it never writes a doc whole.
export function claudeArgs(
  config: RegenConfig,
  manifest: Manifest,
  env: Record<string, string | undefined>,
  pass: Pass = 'write'
) {
  const model = env[config.modelEnv]?.trim() || config.model;
  const docTools = manifest.docs.flatMap(({ path }) =>
    pass === 'write' ? [`Edit(${path})`, `Write(${path})`] : [`Edit(${path})`]
  );

  return [
    '-p',
    `${PASS_COMMANDS[pass]} ${manifest.id}`,
    '--model',
    model,
    '--output-format',
    'json',
    // No user settings, hooks or plugins from the machine it runs on
    '--setting-sources',
    'project',
    '--allowedTools',
    ...config.allowedTools,
    ...docTools
  ];
}

interface TurnUsage {
  cache_creation_input_tokens?: number;
  cache_read_input_tokens?: number;
  input_tokens?: number;
}

// --output-format json prints one result object. stream-json --verbose
// prints one line per message, the result last, and the usage of every
// turn. A turn's input is the whole context at that point, so the largest
// one is the peak context. The result's usage only has the sum of turns.
export function parseClaudeOutput(
  stdout: string
):
  | { output: Record<string, unknown>; peakContextTokens: number | null }
  | undefined {
  try {
    const output = JSON.parse(stdout);

    if (output?.type === 'result' || !('type' in (output ?? {}))) {
      return { output, peakContextTokens: null };
    }
  } catch {
    // A stream, or no JSON at all
  }

  let output: Record<string, unknown> | undefined;
  let peak: number | null = null;

  for (const line of stdout.split('\n')) {
    let message: {
      message?: { usage?: TurnUsage };
      type?: string;
    };

    try {
      message = JSON.parse(line);
    } catch {
      continue;
    }

    if (message.type === 'result') {
      output = message as Record<string, unknown>;
    }

    const usage = message.type === 'assistant' && message.message?.usage;

    if (usage) {
      const context =
        (usage.input_tokens ?? 0) +
        (usage.cache_read_input_tokens ?? 0) +
        (usage.cache_creation_input_tokens ?? 0);

      peak = Math.max(peak ?? 0, context);
    }
  }

  return output ? { output, peakContextTokens: peak } : undefined;
}

const CREDENTIALS = ['CLAUDE_CODE_OAUTH_TOKEN', 'ANTHROPIC_API_KEY'];

// A fresh config dir keeps the user's CLAUDE.md, memory, settings and plugins
// out of the run, so a local run sees what CI sees. Auth then has to come from
// the environment, as in CI.
export function claudeEnv(
  env: Record<string, string | undefined>,
  configDir: string
) {
  const result: Record<string, string | undefined> = {
    ...env,
    CLAUDE_CONFIG_DIR: configDir
  };
  let hasCredential = false;

  for (const name of CREDENTIALS) {
    const value = env[name]?.trim();

    if (value) {
      result[name] = value;
      hasCredential = true;
    } else {
      delete result[name];
    }
  }

  if (!hasCredential) {
    throw new Error(
      'No credential. Run `claude setup-token` and export CLAUDE_CODE_OAUTH_TOKEN, or export ANTHROPIC_API_KEY.'
    );
  }

  return result;
}

export interface RunOutcome {
  // Doc contents before and after the run, undefined when missing
  after: Record<string, string | undefined>;
  before: Record<string, string | undefined>;
  docs: string[];
  is_error: boolean;
  mode: 'scratch' | 'update';
  permissionDenials: PermissionDenial[];
  status: number | null;
}

// Scratch mode rewrites every doc, so a doc that is missing or unchanged
// after the run means the run did not do its job, whatever claude reports.
// Update mode may leave a doc as it was, when the diff touches none of its
// rows, but never drops a row ID: rows are retired, not removed.
// A denied tool call is only a warning: the model may have tried a shortcut
// outside the allowlist and still finished.
export function assessRun(outcome: RunOutcome) {
  const problems: string[] = [];
  const warnings: string[] = [];

  if (outcome.status !== 0 || outcome.is_error) {
    problems.push(`claude reported an error (exit ${outcome.status})`);
  }

  for (const path of outcome.docs) {
    const after = outcome.after[path];
    const before = outcome.before[path];

    if (outcome.mode === 'scratch') {
      if (after === undefined) {
        problems.push(`${path} was not written`);
      } else if (after === before) {
        problems.push(`${path} was not rewritten`);
      }

      continue;
    }

    if (after === undefined) {
      problems.push(`${path} was deleted`);

      continue;
    }

    const ids = rowIds(after);
    const kept = new Set(ids);
    const lost = rowIds(before ?? '').filter((id) => !kept.has(id));
    const reused = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];

    if (lost.length > 0) {
      problems.push(`${path} lost row IDs: ${lost.join(', ')}`);
    }

    if (reused.length > 0) {
      problems.push(`${path} reuses row IDs: ${reused.join(', ')}`);
    }
  }

  if (outcome.permissionDenials.length > 0) {
    const tools = outcome.permissionDenials.map(describeDenial);

    warnings.push(
      `${tools.length} tool call${tools.length === 1 ? '' : 's'} denied: ${tools.join(', ')}`
    );
  }

  return { problems, warnings };
}

// A tool call the run's permissions refused, as claude -p reports it
export interface PermissionDenial {
  tool_input?: { command?: string; file_path?: string; [key: string]: unknown };
  tool_name?: string;
}

// The path or command shows why a rule didn't match, the name alone doesn't
function describeDenial({ tool_input, tool_name }: PermissionDenial) {
  const name = tool_name ?? 'unknown';
  const target = tool_input?.file_path ?? tool_input?.command;

  return target === undefined ? name : `${name}(${target})`;
}

// What a pass reports, a subset of the result object of claude -p
export interface PassOutput {
  api_error_status?: number;
  api_error_type?: string;
  is_error?: boolean;
  permission_denials?: PermissionDenial[];
  result?: string;
  total_cost_usd?: number;
}

export type PassRun =
  | { kind: 'no-credential'; message: string }
  | { kind: 'no-json'; stdout: string }
  | { kind: 'ok'; output: PassOutput; status: number | null };

export interface PassesDeps {
  // check --docs-only, problems already formatted
  check: () => { ok: boolean; problems: string[] };
  // Removes the docs from the working tree. They stay in git.
  clearDocs: () => void;
  docs: string[];
  mode: 'scratch' | 'update';
  readDocs: () => Record<string, string | undefined>;
  run: (pass: Pass) => PassRun;
}

export interface PassesReport {
  // The sum over the passes that ran, null when one of them reported none
  costUsd: number | null;
  credential: 'missing' | 'rejected' | null;
  ok: boolean;
  problems: string[];
  // The write pass's change summary, then the verify pass's under ## Verify
  summary: string;
  warnings: string[];
}

// Runs the write pass, then the verify pass, then check. In scratch mode the
// docs are deleted first, so the write pass cannot keep their old text and a
// doc it doesn't write fails as not written. A pass that fails
// stops the regen, and the docs stay as it left them. The verify pass is
// judged like an update against what the write pass wrote: it may leave a
// doc as it is, but never delete one or drop a row ID.
export function runPasses(deps: PassesDeps): PassesReport {
  const report: PassesReport = {
    costUsd: null,
    credential: null,
    ok: false,
    problems: [],
    summary: '',
    warnings: []
  };
  const costs: (number | null)[] = [];
  const summaries: string[] = [];
  const finish = (problems: string[]) => {
    report.costUsd = costs.some((cost) => cost === null)
      ? null
      : costs.reduce<number>((sum, cost) => sum + cost!, 0);
    report.summary = summaries.join('\n\n## Verify\n');
    report.problems = problems;

    return report;
  };

  if (deps.mode === 'scratch') {
    deps.clearDocs();
  }

  for (const pass of ['write', 'verify'] as const) {
    const prefix = pass === 'write' ? '' : 'verify pass: ';
    const before = deps.readDocs();
    let run: PassRun;

    // A crash, such as a timeout, keeps what the earlier passes reported
    try {
      run = deps.run(pass);
    } catch (error) {
      costs.push(null);

      return finish([`${prefix}${(error as Error).message}`]);
    }

    if (run.kind === 'no-credential') {
      report.credential = 'missing';

      return finish([run.message]);
    }

    if (run.kind === 'no-json') {
      costs.push(null);

      return finish([`${prefix}claude printed no JSON result:\n${run.stdout}`]);
    }

    const { output } = run;

    costs.push(output.total_cost_usd ?? null);
    summaries.push(output.result ?? '');
    report.credential = credentialProblem(output);

    if (report.credential) {
      return finish([`credential rejected: ${output.result ?? ''}`]);
    }

    const { problems, warnings } = assessRun({
      after: deps.readDocs(),
      before,
      docs: deps.docs,
      is_error: !!output.is_error,
      mode: pass === 'write' ? deps.mode : 'update',
      permissionDenials: output.permission_denials ?? [],
      status: run.status
    });

    report.warnings.push(...warnings.map((warning) => prefix + warning));

    if (problems.length > 0) {
      return finish(problems.map((problem) => prefix + problem));
    }
  }

  const result = deps.check();

  report.ok = result.ok;

  return finish(result.problems);
}
