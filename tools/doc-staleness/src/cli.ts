import { spawnSync } from 'node:child_process';
import {
  appendFileSync,
  closeSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { checkManifest, recordState, type CheckResult } from './check.ts';
import {
  formatProblem,
  renderComment,
  triage,
  type RegenReport
} from './ci.ts';
import { changedFiles, changesSince, headCommit, sourceDiff } from './git.ts';
import { findManifests, saveManifest } from './manifest.ts';
import {
  buildRegenInput,
  claudeArgs,
  claudeEnv,
  docFiles,
  loadRegenConfig,
  parseStream,
  regenDocs,
  regenPlan,
  runTimeout,
  type ClaudeRun,
  type RegenPlan
} from './regen.ts';
import { createFsRepo, REPO_ROOT } from './repo.ts';
import { buildSite } from './site.ts';
import { computeSourceSet, describeSourceSet } from './source-set.ts';
import { copyDocsBack, writeWorkDir } from './workdir.ts';

const USAGE = `Usage: node tools/doc-staleness/src/cli.ts <command>

  check [--json] [--docs-only] [id...]
                                  exit 1 when a doc is stale or broken,
                                  --docs-only skips staleness
  record <id>                     store the current state in the manifest
  changed <id> [--since <sha>]    source files changed since the verified commit
  sources <id>                    the source set with the hash mode of each entry
  plan [id]                       what regen must do, as JSON. Without an id,
                                  a list with the plan of every doc
  diff <id>                       the source-set diff an update run reads
  regen <id>                      write the docs headless, check them and send
                                  the problems back, at most 3 times. Logs
                                  every turn to $DOC_REGEN_LOG_DIR, the temp
                                  dir by default
  ci --out <file> --comment <file>
                                  check every doc, regen the stale ones and
                                  record them when all pass, exit 1 otherwise.
                                  Writes the reports as JSON and the PR comment
                                  as markdown, empty when every doc was fresh
  site --out <dir> --repo <owner/name> [--commit <sha>]
                                  render every manifest's docs to a static
                                  site, citations linked to GitHub at the
                                  commit, HEAD by default`;

class UsageError extends Error {}

// A scratch write takes about 10 minutes. A hung run must not block CI
// forever.
const CLAUDE_TIMEOUT_MS = 45 * 60 * 1000;
// Every round of one regen, the write and its send-backs. It stays under
// the docs job's 60 minutes, so the tool still reports and its log uploads.
const REGEN_BUDGET_MS = 50 * 60 * 1000;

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
  } else if (results.length === 0) {
    console.log('no docs');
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
  const plans =
    id === undefined
      ? findManifests(REPO_ROOT).map(({ manifest }) => getPlan(manifest.id))
      : getPlan(id);

  console.log(JSON.stringify(plans, null, 2));

  return 0;
}

// The source-set diff an update run gets
function diffText({ changed, since }: RegenPlan) {
  const output = sourceDiff(
    REPO_ROOT,
    since!,
    changed!.map(({ file }) => file)
  );
  const lines = [output];

  // git diff skips untracked files, so an added file without a header is one
  for (const { file, status } of changed!) {
    if (status === 'added' && !output.includes(`diff --git a/${file} `)) {
      lines.push(`untracked new file, read it whole: ${file}`);
    }
  }

  return `${lines.join('\n')}\n`;
}

function diff([id]: string[]) {
  const plan = getPlan(id);

  if (plan.mode !== 'update') {
    throw new Error(`${id} is in ${plan.mode} mode, there is no diff to read`);
  }

  process.stdout.write(diffText(plan));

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

// One headless claude run in the run's folder, the same locally and in CI.
// Its folder is its working directory, so it reads nothing else. Every event
// it prints goes straight to the log, so a run killed from outside still
// leaves its turns there.
function runHeadless(
  args: string[],
  {
    cwd,
    env,
    log,
    prompt,
    timeout
  }: {
    cwd: string;
    env: Record<string, string | undefined>;
    log: string;
    prompt: string;
    timeout: number;
  }
): ClaudeRun {
  const start = existsSync(log) ? statSync(log).size : 0;
  const fd = openSync(log, 'a');
  let run: ReturnType<typeof spawnSync>;

  try {
    run = spawnSync('claude', args, {
      cwd,
      env,
      input: prompt,
      stdio: ['pipe', fd, 'inherit'],
      timeout
    });
  } finally {
    closeSync(fd);
  }

  if (run.error) {
    throw run.error;
  }

  const stdout = readFileSync(log).subarray(start).toString('utf8');
  const output = parseStream(stdout);

  return output
    ? { kind: 'ok', output, status: run.status }
    : { kind: 'no-json', stdout: stdout.slice(-4000) };
}

function regenLogPath(id: string) {
  const dir = process.env.DOC_REGEN_LOG_DIR?.trim() || tmpdir();
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');

  mkdirSync(dir, { recursive: true });

  return join(dir, `regen-${id}-${stamp}.jsonl`);
}

// Writes the docs of a doc that is not fresh, checks them and sends the
// problems back, then reports what happened. The docs are left as the run
// wrote them, also when it failed.
function runRegen(id: string): RegenReport {
  const { manifest } = getManifest(id);
  const plan = getPlan(id);
  const { changed, mode, reason } = plan;

  if (mode === 'fresh') {
    throw new Error(`${id} is fresh, there is nothing to regen`);
  }

  console.log(
    mode === 'scratch'
      ? `regen ${id} from scratch: ${reason}`
      : `update ${id}: ${changed!.length} changed source file(s)`
  );

  const config = loadRegenConfig(REPO_ROOT);
  const docs = docFiles(manifest);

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

  const input = buildRegenInput(
    createFsRepo(REPO_ROOT),
    manifest,
    plan,
    config,
    mode === 'update' ? diffText(plan) : undefined
  );
  const log = regenLogPath(id);
  const deadline = Date.now() + REGEN_BUDGET_MS;
  // One config dir for every round, as it holds the session a send-back
  // resumes
  const configDir = mkdtempSync(join(tmpdir(), 'doc-claude-'));
  let workDir: string | undefined;
  let result: ReturnType<typeof regenDocs>;

  console.log(`log: ${log}`);

  try {
    const runDir = mkdtempSync(join(tmpdir(), `doc-regen-${id}-`));
    const env = claudeEnv(process.env, configDir);

    workDir = runDir;
    writeWorkDir(runDir, input.files, docs);

    result = regenDocs({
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
      log: (entry) => appendFileSync(log, `${JSON.stringify(entry)}\n`),
      mode,
      prompt: input.prompt,
      readDocs: () => {
        const repo = createFsRepo(REPO_ROOT);

        return Object.fromEntries(
          docs.map((path) => [path, repo.readFile(path)])
        );
      },
      run: (prompt, resume) => {
        appendFileSync(
          log,
          `${JSON.stringify({ prompt, resume: resume ?? null, type: 'prompt' })}\n`
        );

        const run = (() => {
          try {
            return runHeadless(
              claudeArgs(config, manifest, process.env, resume),
              {
                cwd: runDir,
                env,
                log,
                prompt,
                timeout: runTimeout(deadline, Date.now(), CLAUDE_TIMEOUT_MS)
              }
            );
          } finally {
            copyDocsBack(runDir, REPO_ROOT, docs);
          }
        })();

        if (run.kind === 'ok') {
          console.log(run.output.result ?? '');
          console.log(`cost: ${run.output.total_cost_usd ?? 'unknown'} USD`);
        }

        return run;
      }
    });
  } finally {
    if (workDir) {
      rmSync(workDir, { force: true, recursive: true });
    }

    rmSync(configDir, { force: true, recursive: true });
  }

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

function optionValue(args: string[], name: string, placeholder = 'file') {
  const index = args.indexOf(name);
  const value = index === -1 ? undefined : args[index + 1];

  if (!value || value.startsWith('--')) {
    throw new UsageError(`Missing ${name} <${placeholder}>`);
  }

  return value;
}

function runUrl() {
  const { GITHUB_REPOSITORY, GITHUB_RUN_ID, GITHUB_SERVER_URL } = process.env;

  return GITHUB_SERVER_URL && GITHUB_REPOSITORY && GITHUB_RUN_ID
    ? `${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}`
    : undefined;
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

  writeFileSync(out, `${JSON.stringify({ broken, ok, reports }, null, 2)}\n`);
  writeFileSync(
    commentPath,
    renderComment({ broken, reports }, runUrl()) ?? ''
  );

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

function site(args: string[]) {
  const out = optionValue(args, '--out', 'dir');
  const repo = optionValue(args, '--repo', 'owner/name');
  const commit = args.includes('--commit')
    ? optionValue(args, '--commit', 'sha')
    : headCommit(REPO_ROOT);

  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) {
    throw new UsageError(`--repo must be owner/name, got '${repo}'`);
  }

  const pages = buildSite(
    createFsRepo(REPO_ROOT),
    findManifests(REPO_ROOT).map(({ manifest }) => manifest),
    { commit, repo }
  );

  for (const [path, html] of pages) {
    const file = join(out, path);

    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, html);
  }

  console.log(`Wrote ${pages.size} pages to ${out}`);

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
  site,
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
