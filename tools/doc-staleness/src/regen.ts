import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { getStaleness } from './check.ts';
import { credentialProblem } from './ci.ts';
import type { FileChange } from './git.ts';
import { isInside, type DocOwner, type Manifest } from './manifest.ts';
import { parseMarkdown } from './markdown.ts';
import { quotePath } from './quotes.ts';
import type { Repo } from './repo.ts';
import {
  computeSourceSet,
  describeSourceSet,
  type DescribedEntry
} from './source-set.ts';

// What a regen run does. The script decides the mode, the model only
// writes.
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

// Model and prompt of the headless run, shared by local runs and CI (#7)
export interface RegenConfig {
  // The prompt file sent after the input files. The manifest lists it as a
  // prompt too, so a change to it rewrites the docs.
  instructions: string;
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

// Where the update-mode diff sits in the run's folder
export const DIFF_PATH = 'regen-input/source.diff';

// The docs and the quote file beside each, the only files a run writes
export const docFiles = (manifest: Manifest) =>
  manifest.docs.flatMap(({ path }) => [path, quotePath(path)]);

export interface RegenInput {
  // Repo-relative path to content, written to the run's folder
  files: Map<string, string>;
  prompt: string;
}

const PARTS_NOTE =
  '// Excerpt: only these parts of the file are in the source set.';

const byKey = <T>([a]: [string, T], [b]: [string, T]) =>
  a < b ? -1 : a > b ? 1 : 0;

// The run's input: the source set, the prompt files other than the
// instructions and, in update mode, the diff and the current docs. The prompt
// holds every input file first and the instructions last.
export function buildRegenInput(
  repo: Repo,
  manifest: Manifest,
  plan: RegenPlan,
  config: Pick<RegenConfig, 'instructions'>,
  diff?: string
): RegenInput {
  // Else a change to the instructions would never make the docs stale
  if (!manifest.prompts.includes(config.instructions)) {
    throw new Error(`${manifest.id}: prompts must list ${config.instructions}`);
  }

  const files = new Map<string, string>();
  const read = (path: string) => {
    const content = repo.readFile(path);

    if (content === undefined) {
      throw new Error(`${path} not found`);
    }

    return content;
  };

  for (const [file, entry] of [...computeSourceSet(repo, manifest)].sort(
    byKey
  )) {
    files.set(
      file,
      entry.full
        ? read(file)
        : [
            PARTS_NOTE,
            ...[...entry.parts]
              .sort(byKey)
              .map(([part, text]) => `\n// ${part}\n${text}`)
          ].join('\n') + '\n'
    );
  }

  for (const path of manifest.prompts) {
    if (path !== config.instructions) {
      files.set(path, read(path));
    }
  }

  if (plan.mode === 'update') {
    files.set(DIFF_PATH, diff ?? '');

    for (const path of docFiles(manifest)) {
      const content = repo.readFile(path);

      if (content !== undefined) {
        files.set(path, content);
      }
    }
  }

  const documents = [...files].map(
    ([path, content]) =>
      `<document path="${path}">\n${content.trimEnd()}\n</document>`
  );
  const run = [
    `Feature: ${manifest.id}, ${manifest.title}`,
    `Mode: ${plan.mode} (${plan.reason})`,
    'Docs:',
    ...manifest.docs.map(
      ({ owner, path }) => `- ${path} (${owner}), quotes in ${quotePath(path)}`
    ),
    ...(plan.mode === 'update'
      ? [
          `Changed since ${plan.since}, diff in ${DIFF_PATH}:`,
          ...(plan.changed ?? []).map(
            ({ file, status }) => `- ${file} (${status})`
          )
        ]
      : [])
  ];

  return {
    files,
    prompt:
      [
        `<documents>\n${documents.join('\n')}\n</documents>`,
        `<run>\n${run.join('\n')}\n</run>`,
        `<instructions>\n${read(config.instructions).trimEnd()}\n</instructions>`
      ].join('\n\n') + '\n'
  };
}

// The only tools a run has. Every other built-in, such as Bash, agents,
// skills or workflows, is not loaded at all, so it needs no deny rule.
export const RUN_TOOLS = ['Read', 'Grep', 'Glob', 'Edit', 'Write'];

// The run reads its own folder and writes only the docs and their quote
// files. It gets no shell, so it can't plan, diff or check: the runner does.
// The prompt comes on stdin.
export function claudeArgs(
  config: RegenConfig,
  manifest: Manifest,
  env: Record<string, string | undefined>,
  resume?: string
) {
  const model = env[config.modelEnv]?.trim() || config.model;
  const docTools = docFiles(manifest).flatMap((path) => [
    `Edit(${path})`,
    `Write(${path})`
  ]);

  return [
    '-p',
    '--model',
    model,
    // Every turn, so the log shows what the model read and wrote
    '--output-format',
    'stream-json',
    '--verbose',
    // No user settings, hooks or plugins from the machine it runs on
    '--setting-sources',
    'project',
    ...(resume ? ['--resume', resume] : []),
    '--tools',
    RUN_TOOLS.join(','),
    // Edits and writes need permission, granted for these paths only
    '--allowedTools',
    ...docTools
  ];
}

// The result event of a stream-json run: its last line of type result
export function parseStream(stdout: string): ClaudeOutput | undefined {
  let result: ClaudeOutput | undefined;

  for (const line of stdout.split('\n')) {
    try {
      const event = JSON.parse(line);

      if (event?.type === 'result') {
        result = event;
      }
    } catch {
      // Not an event, such as a warning
    }
  }

  return result;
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

// What a run reports, a subset of the result object of claude -p
export interface ClaudeOutput {
  api_error_status?: number;
  api_error_type?: string;
  is_error?: boolean;
  permission_denials?: PermissionDenial[];
  result?: string;
  session_id?: string;
  total_cost_usd?: number;
}

export type ClaudeRun =
  | { kind: 'no-credential'; message: string }
  | { kind: 'no-json'; stdout: string }
  | { kind: 'ok'; output: ClaudeOutput; status: number | null };

export interface RegenDeps {
  // check --docs-only, problems already formatted
  check: () => { ok: boolean; problems: string[] };
  // Removes the docs and quote files from the working tree. They stay in git.
  clearDocs: () => void;
  // The docs and their quote files
  docs: string[];
  // A runner event for the run's log, such as a check round
  log: (entry: Record<string, unknown>) => void;
  mode: 'scratch' | 'update';
  // The first prompt: input files, then instructions
  prompt: string;
  readDocs: () => Record<string, string | undefined>;
  // One claude run. A send-back resumes the session of the run before.
  run: (prompt: string, resume: string | undefined) => ClaudeRun;
}

export interface RegenOutcome {
  // Summed over every run, null when a run reported none
  costUsd: number | null;
  credential: 'missing' | 'rejected' | null;
  ok: boolean;
  problems: string[];
  // The change summary, the final message of the last run
  summary: string;
  warnings: string[];
}

// Check problems are sent back to the model at most this often
export const MAX_SEND_BACKS = 3;

// A run shorter than this can't fix anything, so it isn't started
const MIN_RUN_MS = 2 * 60 * 1000;

// The timeout of the next run: its own cap, or the time left in the regen's
// budget when that is shorter. The budget keeps every round inside the CI
// job's limit, so the tool still reports and uploads its log.
export function runTimeout(deadline: number, now: number, capMs: number) {
  const left = deadline - now;

  if (left < MIN_RUN_MS) {
    throw new Error(
      `regen time budget is spent, ${Math.max(0, Math.round(left / 1000))}s left`
    );
  }

  return Math.min(capMs, left);
}

export function sendBackPrompt(problems: string[]) {
  return `The runner ran \`check\` on your docs and quote files. It found these problems:

${problems.map((problem) => `- ${problem}`).join('\n')}

Fix every one in the docs and quote files, as the instructions say. Then reply with the whole change summary again, in its format, covering the run so far.
`;
}

// Runs claude, then check. Check problems go back to the same session, at
// most MAX_SEND_BACKS times. In scratch mode the docs are deleted first, so
// the run cannot keep their old text and a doc it doesn't write fails as not
// written. A run that fails stops the regen, and the docs stay as it left
// them.
export function regenDocs(deps: RegenDeps): RegenOutcome {
  const report: RegenOutcome = {
    costUsd: null,
    credential: null,
    ok: false,
    problems: [],
    summary: '',
    warnings: []
  };
  let cost: number | null = 0;

  if (deps.mode === 'scratch') {
    deps.clearDocs();
  }

  const before = deps.readDocs();
  let prompt = deps.prompt;
  let resume: string | undefined;

  for (let round = 1; ; round++) {
    let run: ClaudeRun;

    // A crash, such as a timeout. The crashed run's cost is unknown, so the
    // total is too.
    try {
      run = deps.run(prompt, resume);
    } catch (error) {
      return {
        ...report,
        costUsd: null,
        problems: [(error as Error).message]
      };
    }

    if (run.kind === 'no-credential') {
      return { ...report, credential: 'missing', problems: [run.message] };
    }

    if (run.kind === 'no-json') {
      return {
        ...report,
        costUsd: null,
        problems: [`claude printed no result event:\n${run.stdout}`]
      };
    }

    const { output } = run;

    cost =
      cost === null || output.total_cost_usd === undefined
        ? null
        : cost + output.total_cost_usd;
    report.costUsd = cost;
    report.summary = output.result ?? '';
    report.credential = credentialProblem(output);

    if (report.credential) {
      return {
        ...report,
        problems: [`credential rejected: ${report.summary}`]
      };
    }

    const { problems, warnings } = assessRun({
      after: deps.readDocs(),
      before,
      docs: deps.docs,
      is_error: !!output.is_error,
      mode: deps.mode,
      permissionDenials: output.permission_denials ?? [],
      status: run.status
    });

    report.warnings.push(...warnings);

    if (problems.length > 0) {
      return { ...report, problems };
    }

    const result = deps.check();

    deps.log({
      ok: result.ok,
      problems: result.problems,
      round,
      type: 'check'
    });

    if (result.ok) {
      return { ...report, ok: true, problems: [] };
    }

    if (round > MAX_SEND_BACKS) {
      return { ...report, problems: result.problems };
    }

    resume = output.session_id;

    if (!resume) {
      return {
        ...report,
        problems: [
          ...result.problems,
          'the run reported no session to send the problems back to'
        ]
      };
    }

    prompt = sendBackPrompt(result.problems);
  }
}
