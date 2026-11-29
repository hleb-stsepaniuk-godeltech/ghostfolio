import { checkManifest, recordState, type CheckResult } from './check.ts';
import { changedFiles, headCommit } from './git.ts';
import { findManifests, saveManifest } from './manifest.ts';
import { createFsRepo, REPO_ROOT } from './repo.ts';
import { computeSourceSet, describeSourceSet } from './source-set.ts';

const USAGE = `Usage: node tools/doc-staleness/src/cli.ts <command>

  check [--json] [id...]          exit 1 when a doc is stale or broken
  record <id>                     store the current state in the manifest
  changed <id> [--since <sha>]    source files changed since the verified commit
  sources <id>                    the source set with the hash mode of each entry`;

class UsageError extends Error {}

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
  const ids = args.filter((arg) => arg !== '--json');
  const repo = createFsRepo(REPO_ROOT);
  const manifests = ids.length
    ? ids.map((id) => getManifest(id).manifest)
    : findManifests(REPO_ROOT).map(({ manifest }) => manifest);
  const results: CheckResult[] = manifests.map((manifest) =>
    checkManifest(repo, manifest)
  );
  const ok = results.every((result) => result.ok);

  if (json) {
    console.log(JSON.stringify({ ok, results }, null, 2));
  } else {
    for (const result of results) {
      console.log(`${result.ok ? 'fresh' : 'FAIL '} ${result.id}`);

      for (const problem of result.problems) {
        const where = problem.doc
          ? `${problem.doc}${problem.line ? `:${problem.line}` : ''}: `
          : '';

        console.log(`  ${problem.kind}: ${where}${problem.message}`);
      }
    }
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
  record,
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
