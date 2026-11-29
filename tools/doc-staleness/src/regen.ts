import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { getStaleness } from './check.ts';
import type { DocOwner, Manifest } from './manifest.ts';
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

export function regenPlan(repo: Repo, manifest: Manifest): RegenPlan {
  const staleness = getStaleness(repo, manifest);

  if (staleness.error) {
    throw new Error(staleness.error);
  }

  const base = {
    docs: manifest.docs.map(({ owner, path }) => ({
      exists: repo.fileExists(path),
      owner,
      path
    })),
    id: manifest.id,
    prompts: manifest.prompts,
    since: manifest.recorded.verifiedCommit,
    sources: describeSourceSet(computeSourceSet(repo, manifest))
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

  if (staleness.sourcesChanged) {
    return { ...base, mode: 'update', reason: 'source set changed' };
  }

  return { ...base, mode: 'fresh', reason: 'docs are fresh' };
}

export function loadRegenConfig(repoRoot: string): RegenConfig {
  return JSON.parse(readFileSync(join(repoRoot, REGEN_CONFIG_PATH), 'utf8'));
}

// The run may read anything but write only the docs of this manifest
export function claudeArgs(
  config: RegenConfig,
  manifest: Manifest,
  env: Record<string, string | undefined>
) {
  const model = env[config.modelEnv]?.trim() || config.model;
  const docTools = manifest.docs.flatMap(({ path }) => [
    `Edit(${path})`,
    `Write(${path})`
  ]);

  return [
    '-p',
    `/regen-docs ${manifest.id}`,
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
  permissionDenials: { tool_name?: string }[];
  status: number | null;
}

// Scratch mode rewrites every doc, so a doc that is missing or unchanged
// after the run means the run did not do its job, whatever claude reports.
// A denied tool call is only a warning: the model may have tried a shortcut
// outside the allowlist and still finished.
export function assessRun(outcome: RunOutcome) {
  const problems: string[] = [];
  const warnings: string[] = [];

  if (outcome.status !== 0 || outcome.is_error) {
    problems.push(`claude reported an error (exit ${outcome.status})`);
  }

  for (const path of outcome.docs) {
    if (outcome.after[path] === undefined) {
      problems.push(`${path} was not written`);
    } else if (outcome.after[path] === outcome.before[path]) {
      problems.push(`${path} was not rewritten`);
    }
  }

  if (outcome.permissionDenials.length > 0) {
    const tools = outcome.permissionDenials.map(
      ({ tool_name }) => tool_name ?? 'unknown'
    );

    warnings.push(
      `${tools.length} tool call${tools.length === 1 ? '' : 's'} denied: ${tools.join(', ')}`
    );
  }

  return { problems, warnings };
}
