import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { checkManifest, recordState, type CheckResult } from './check.ts';
import {
  credentialProblem,
  formatProblem,
  renderComment,
  triage,
  type RegenReport
} from './ci.ts';
import {
  changedFiles,
  changesSince,
  fileAtCommit,
  headCommit,
  sourceDiff,
  zeroContextDiff
} from './git.ts';
import { findManifests, saveManifest } from './manifest.ts';
import {
  claudeArgs,
  claudeEnv,
  loadRegenConfig,
  parseClaudeOutput,
  regenPlan,
  runPasses
} from './regen.ts';
import { createFsRepo, REPO_ROOT } from './repo.ts';
import {
  assessReview,
  loadReviewConfig,
  reviewArgs,
  reviewItems,
  type ReviewOutput,
  type UnsupportedClaim
} from './review.ts';
import { computeSourceSet, describeSourceSet } from './source-set.ts';

const USAGE = `Usage: node tools/doc-staleness/src/cli.ts <command>

  check [--json] [--docs-only] [id...]
                                  exit 1 when a doc is stale or broken,
                                  --docs-only skips staleness
  record <id>                     store the current state in the manifest
  changed <id> [--since <sha>]    source files changed since the verified commit
  sources <id>                    the source set with the hash mode of each entry
  plan <id>                       what regen must do, as JSON
  diff <id>                       the source-set diff an update run reads
  regen <id>                      run /regen-docs, then /verify-docs, headless,
                                  then check the docs
  review-items <id> [--full]      what the reviewer must check, as JSON
  review <id> [--full] [--out <file>]
                                  run /review-docs headless, exit 1 when a
                                  claim is unsupported or a required item
                                  was not checked. Without --full it checks
                                  what changed since the verified commit
  ci --out <file> --comment <file>
                                  check every doc, regen the stale ones and
                                  record them when all pass, exit 1 otherwise.
                                  Writes the reports as JSON and the PR comment
                                  as markdown, empty when every doc was fresh`;

class UsageError extends Error {}

// A scratch write pass takes about 10 minutes. A hung run must not block CI
// forever. The limit is per run, and a regen is two runs.
const CLAUDE_TIMEOUT_MS = 45 * 60 * 1000;

function getManifest(id: string | undefined) {
  if (!id) {
    throw new UsageError('Missing doc id');
  }

  const found = findManifests(REPO_ROOT).find(
    ({ manifest }) => manifest.id === id
  );

  if (!found) {
    throw new UsageError(`No manifest with id '${id}'`);
  }

  return found;
}

function check(args: string[]) {
  const json = args.includes('--json');
  const docsOnly = args.includes('--docs-only');
  const unknown = args.filter(
    (arg) => arg.startsWith('--') && !['--docs-only', '--json'].includes(arg)
  );

  if (unknown.length > 0) {
    throw new UsageError(`Unknown option ${unknown.join(', ')}`);
  }

  const ids = args.filter((arg) => !arg.startsWith('--'));
  const repo = createFsRepo(REPO_ROOT);
  const manifests = ids.length
    ? ids.map((id) => getManifest(id).manifest)
    : findManifests(REPO_ROOT).map(({ manifest }) => manifest);
  const results: CheckResult[] = manifests.map((manifest) =>
    checkManifest(repo, manifest, { docsOnly })
  );
  const ok = results.every((result) => result.ok);

  if (json) {
    console.log(JSON.stringify({ ok, results }, null, 2));
  } else {
    for (const result of results) {
      console.log(
        `${result.ok ? (docsOnly ? 'ok   ' : 'fresh') : 'FAIL '} ${result.id}`
      );
      printProblems(result);
    }
  }

  return ok ? 0 : 1;
}

function printProblems(result: CheckResult) {
  for (const problem of result.problems) {
    console.log(`  ${formatProblem(problem)}`);
  }
}

function getPlan(id: string | undefined) {
  const { manifest } = getManifest(id);

  return regenPlan(createFsRepo(REPO_ROOT), manifest, (since) =>
    changesSince(REPO_ROOT, since)
  );
}

function plan([id]: string[]) {
  console.log(JSON.stringify(getPlan(id), null, 2));

  return 0;
}

function diff([id]: string[]) {
  const { changed, mode, since } = getPlan(id);

  if (mode !== 'update') {
    throw new Error(`${id} is in ${mode} mode, there is no diff to read`);
  }

  const output = sourceDiff(
    REPO_ROOT,
    since!,
    changed!.map(({ file }) => file)
  );

  console.log(output);

  // git diff skips untracked files, so an added file without a header is one
  for (const { file, status } of changed!) {
    if (status === 'added' && !output.includes(`diff --git a/${file} `)) {
      console.log(`untracked new file, read it whole: ${file}`);
    }
  }

  return 0;
}

// The model writes the docs, this script decides whether it runs and whether
// the result passes. A fresh doc never starts a run, so it costs nothing.
function regen([id]: string[]) {
  const { mode } = getPlan(id);

  if (mode === 'fresh') {
    console.log(`fresh ${id}, nothing to regen`);

    return 0;
  }

  const report = runRegen(id!);

  for (const problem of report.problems) {
    console.error(`FAIL    ${problem}`);
  }

  return report.ok ? 0 : 1;
}

interface ClaudeOutput {
  api_error_status?: number;
  api_error_type?: string;
  is_error?: boolean;
  permission_denials?: { tool_name?: string }[];
  result?: string;
  duration_ms?: number;
  // Per model: tokens summed over turns, and the context window
  modelUsage?: Record<string, unknown>;
  num_turns?: number;
  // Set when the run was given --json-schema
  structured_output?: unknown;
  total_cost_usd?: number;
  // Summed over turns
  usage?: Record<string, unknown>;
}

type HeadlessRun =
  | { kind: 'no-credential'; message: string }
  | { kind: 'no-json'; stdout: string }
  | {
      kind: 'ok';
      output: ClaudeOutput;
      // null for --output-format json, which has no per-turn usage
      peakContextTokens: number | null;
      status: number | null;
    };

// One headless claude run in a fresh config dir, the same locally and in CI
function runHeadless(args: string[]): HeadlessRun {
  let env: ReturnType<typeof claudeEnv>;
  const configDir = mkdtempSync(join(tmpdir(), 'doc-claude-'));

  try {
    env = claudeEnv(process.env, configDir);
  } catch (error) {
    rmSync(configDir, { force: true, recursive: true });

    return { kind: 'no-credential', message: (error as Error).message };
  }

  const run = (() => {
    try {
      return spawnSync('claude', args, {
        cwd: REPO_ROOT,
        encoding: 'utf8',
        env,
        maxBuffer: 64 * 1024 * 1024,
        stdio: ['ignore', 'pipe', 'inherit'],
        timeout: CLAUDE_TIMEOUT_MS
      });
    } finally {
      rmSync(configDir, { force: true, recursive: true });
    }
  })();

  if (run.error) {
    throw run.error;
  }

  const parsed = parseClaudeOutput(run.stdout);

  return parsed
    ? {
        kind: 'ok',
        output: parsed.output as ClaudeOutput,
        peakContextTokens: parsed.peakContextTokens,
        status: run.status
      }
    : { kind: 'no-json', stdout: run.stdout };
}

// Runs the write pass and the verify pass for a doc that is not fresh, then
// checks the docs, and reports what happened. The docs are left as the runs
// wrote them, also when one failed.
function runRegen(id: string): RegenReport {
  const { manifest } = getManifest(id);
  const { changed, mode, reason } = getPlan(id);

  if (mode === 'fresh') {
    throw new Error(`${id} is fresh, there is nothing to regen`);
  }

  console.log(
    mode === 'scratch'
      ? `regen ${id} from scratch: ${reason}`
      : `update ${id}: ${changed!.length} changed source file(s)`
  );

  const config = loadRegenConfig(REPO_ROOT);
  const docs = manifest.docs.map(({ path }) => path);

  // Scratch mode deletes the docs, so a missing credential must stop first
  try {
    claudeEnv(process.env, '');
  } catch (error) {
    return {
      costUsd: null,
      credential: 'missing',
      id,
      mode,
      ok: false,
      problems: [(error as Error).message],
      summary: ''
    };
  }

  const result = runPasses({
    check: () => {
      const checked = checkManifest(createFsRepo(REPO_ROOT), manifest, {
        docsOnly: true
      });

      console.log(`${checked.ok ? 'checked' : 'FAIL   '} ${id}`);
      printProblems(checked);

      return {
        ok: checked.ok,
        problems: checked.problems.map(formatProblem)
      };
    },
    clearDocs: () => {
      for (const path of docs) {
        rmSync(join(REPO_ROOT, path), { force: true });
      }
    },
    docs,
    mode,
    readDocs: () => {
      const repo = createFsRepo(REPO_ROOT);

      return Object.fromEntries(
        docs.map((path) => [path, repo.readFile(path)])
      );
    },
    run: (pass) => {
      console.log(`${pass} pass`);

      const run = runHeadless(claudeArgs(config, manifest, process.env, pass));

      if (run.kind === 'ok') {
        console.log(run.output.result ?? '');
        console.log(`cost: ${run.output.total_cost_usd ?? 'unknown'} USD`);
      }

      return run;
    }
  });

  for (const warning of result.warnings) {
    console.error(`warning: ${warning}`);
  }

  return {
    costUsd: result.costUsd,
    credential: result.credential,
    id,
    mode,
    ok: result.ok,
    problems: result.problems,
    summary: result.summary
  };
}

function getReviewItems(args: string[]) {
  const full = args.includes('--full');
  const [id] = args.filter(
    (arg, i) => !arg.startsWith('--') && args[i - 1] !== '--out'
  );
  const { manifest } = getManifest(id);

  return reviewItems(createFsRepo(REPO_ROOT), manifest, full, {
    changesSince: (since) => changesSince(REPO_ROOT, since),
    docDiff: (since, path) => zeroContextDiff(REPO_ROOT, since, path),
    fileAtCommit: (since, path) => fileAtCommit(REPO_ROOT, since, path)
  });
}

// What the reviewer must check. The review command runs this itself, the
// script runs it again to judge the result, so both see the same list.
function reviewItemsCommand(args: string[]) {
  console.log(JSON.stringify(getReviewItems(args), null, 2));

  return 0;
}

// An independent run that sees only the docs and the code: no regen
// reasoning, no change summary. The script, not the model, decides the
// verdict.
function review(args: string[]) {
  const items = getReviewItems(args);
  const outIndex = args.indexOf('--out');
  const out = outIndex === -1 ? undefined : optionValue(args, '--out');
  const report = {
    base: items.base,
    costUsd: null as number | null,
    // Tokens and turns of the run, to size the review chunks
    run: null as null | {
      durationMs: number | null;
      modelUsage: Record<string, unknown> | null;
      numTurns: number | null;
      peakContextTokens: number | null;
      usage: Record<string, unknown> | null;
    },
    id: items.id,
    missing: [] as string[],
    mode: items.mode,
    notes: [] as string[],
    ok: false,
    problems: [] as string[],
    required: items.required.length,
    total: items.total,
    unsupported: [] as UnsupportedClaim[]
  };
  const finish = () => {
    if (out) {
      writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`);
    }

    for (const problem of report.problems) {
      console.log(`  ${problem}`);
    }

    console.log(`${report.ok ? 'clean' : 'FAIL '} ${items.id}`);

    return report.ok ? 0 : 1;
  };

  console.log(
    `review ${items.id} (${items.mode}): ${items.required.length} of ${items.total} item(s)`
  );

  if (items.required.length === 0) {
    report.ok = true;

    return finish();
  }

  const run = runHeadless(
    reviewArgs(
      loadReviewConfig(REPO_ROOT),
      items.id,
      items.mode === 'full',
      process.env
    )
  );

  if (run.kind !== 'ok') {
    report.problems.push(
      run.kind === 'no-credential'
        ? run.message
        : `claude printed no JSON result:\n${run.stdout}`
    );

    return finish();
  }

  const { output } = run;

  report.costUsd = output.total_cost_usd ?? null;
  console.log(`cost: ${report.costUsd ?? 'unknown'} USD`);
  report.run = {
    durationMs: output.duration_ms ?? null,
    modelUsage: output.modelUsage ?? null,
    numTurns: output.num_turns ?? null,
    peakContextTokens: run.peakContextTokens,
    usage: output.usage ?? null
  };
  console.log(
    `peak context: ${run.peakContextTokens ?? 'unknown'} tokens, ${output.num_turns ?? '?'} turns`
  );

  if (run.status !== 0 || output.is_error) {
    report.problems.push(
      credentialProblem(output)
        ? `credential rejected: ${output.result ?? ''}`
        : `claude reported an error (exit ${run.status}): ${output.result ?? ''}`
    );

    return finish();
  }

  const result = assessReview(items.required, output.structured_output);
  const structured = output.structured_output as Partial<ReviewOutput>;

  report.missing = result.missing;
  report.notes = Array.isArray(structured?.notes) ? structured.notes : [];
  report.ok = result.ok;
  report.problems = result.problems;
  report.unsupported = result.unsupported;

  for (const note of report.notes) {
    console.log(`  note: ${note}`);
  }

  return finish();
}

function optionValue(args: string[], name: string) {
  const index = args.indexOf(name);
  const value = index === -1 ? undefined : args[index + 1];

  if (!value || value.startsWith('--')) {
    throw new UsageError(`Missing ${name} <file>`);
  }

  return value;
}

// The whole CI run short of git: the workflow commits what this leaves in the
// working tree, and only when it exits 0
function ci(args: string[]) {
  const out = optionValue(args, '--out');
  const commentPath = optionValue(args, '--comment');
  const repo = createFsRepo(REPO_ROOT);
  const manifests = findManifests(REPO_ROOT);
  const { broken, stale } = triage(
    manifests.map(({ manifest }) => checkManifest(repo, manifest))
  );
  const reports: RegenReport[] = [];

  for (const id of stale) {
    // A crash, such as a timed-out run, fails this doc but keeps the reports
    // and the comment of the others
    let report: RegenReport;

    try {
      report = runRegen(id);
    } catch (error) {
      console.error(`FAIL    ${id}: ${(error as Error).message}`);
      report = {
        costUsd: null,
        credential: null,
        id,
        mode: null,
        ok: false,
        problems: [`error: ${(error as Error).message}`],
        summary: ''
      };
    }

    reports.push(report);

    // A credential problem fails every other doc the same way
    if (report.credential) {
      break;
    }
  }

  const ok = broken.length === 0 && reports.every((report) => report.ok);

  if (ok) {
    for (const { id } of reports) {
      record([id]);
    }
  }

  const { GITHUB_REPOSITORY, GITHUB_RUN_ID, GITHUB_SERVER_URL } = process.env;
  const runUrl =
    GITHUB_SERVER_URL && GITHUB_REPOSITORY && GITHUB_RUN_ID
      ? `${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}`
      : undefined;

  writeFileSync(out, `${JSON.stringify({ broken, ok, reports }, null, 2)}\n`);
  writeFileSync(commentPath, renderComment({ broken, reports }, runUrl) ?? '');

  for (const result of broken) {
    console.log(`FAIL  ${result.id}, sources unchanged`);
    printProblems(result);
  }

  return ok ? 0 : 1;
}

function record([id]: string[]) {
  const { manifest, path } = getManifest(id);
  const commit = headCommit(REPO_ROOT);
  const recorded = recordState(createFsRepo(REPO_ROOT), manifest, commit);

  saveManifest(path, recorded);
  console.log(`Recorded ${id} at ${commit}`);

  return 0;
}

function changed(args: string[]) {
  const [id] = args;
  const sinceIndex = args.indexOf('--since');
  const { manifest } = getManifest(id);
  const since =
    sinceIndex === -1 ? manifest.recorded.verifiedCommit : args[sinceIndex + 1];

  if (!since) {
    throw new UsageError(`${id} has no verified commit, pass --since <sha>`);
  }

  const sourceFiles = computeSourceSet(createFsRepo(REPO_ROOT), manifest);

  for (const file of changedFiles(REPO_ROOT, since)) {
    if (sourceFiles.has(file)) {
      console.log(file);
    }
  }

  return 0;
}

function sources([id]: string[]) {
  const { manifest } = getManifest(id);
  const entries = describeSourceSet(
    computeSourceSet(createFsRepo(REPO_ROOT), manifest)
  );

  for (const entry of entries) {
    console.log(
      entry.mode === 'full'
        ? `${entry.file}  full`
        : `${entry.file}  ${entry.parts!.join(', ')}`
    );
  }

  return 0;
}

const commands: Record<string, (args: string[]) => number> = {
  changed,
  check,
  ci,
  diff,
  plan,
  record,
  regen,
  review,
  'review-items': reviewItemsCommand,
  sources
};

function main([command, ...args]: string[]) {
  const run = command ? commands[command] : undefined;

  if (!run) {
    console.error(USAGE);

    return 2;
  }

  try {
    return run(args);
  } catch (error) {
    console.error((error as Error).message);

    if (error instanceof UsageError) {
      console.error(USAGE);
    }

    return 2;
  }
}

process.exitCode = main(process.argv.slice(2));
