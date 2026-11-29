import { execFileSync } from 'node:child_process';

function gitRaw(repoRoot: string, args: string[]) {
  return execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8' });
}

function git(repoRoot: string, args: string[]) {
  return gitRaw(repoRoot, args).trim();
}

export function headCommit(repoRoot: string) {
  return git(repoRoot, ['rev-parse', 'HEAD']);
}

// Changes from the commit to the working tree, so uncommitted edits count
export function changedFiles(repoRoot: string, since: string) {
  const output = git(repoRoot, ['diff', '--name-only', since, '--']);

  return output === '' ? [] : output.split('\n');
}

export interface FileChange {
  file: string;
  status: 'added' | 'deleted' | 'modified';
}

// Changes from the commit to the working tree, untracked files included, so
// a local run sees a new file before it is committed. Renames show as a
// delete and an add. -z keeps git from quoting unusual paths.
export function changesSince(repoRoot: string, since: string) {
  return parseChanges(
    gitRaw(repoRoot, [
      'diff',
      '-z',
      '--name-status',
      '--no-renames',
      since,
      '--'
    ]),
    gitRaw(repoRoot, ['ls-files', '-z', '--others', '--exclude-standard'])
  );
}

// Both outputs are NUL-separated: status and path alternate in the first
export function parseChanges(nameStatus: string, untracked: string) {
  const fields = nameStatus.split('\0').filter(Boolean);
  const changes: FileChange[] = [];

  for (let i = 0; i + 1 < fields.length; i += 2) {
    const status = fields[i];

    changes.push({
      file: fields[i + 1],
      status: status === 'A' ? 'added' : status === 'D' ? 'deleted' : 'modified'
    });
  }

  for (const file of untracked.split('\0').filter(Boolean)) {
    changes.push({ file, status: 'added' });
  }

  return changes;
}

// The file as the commit has it, undefined when it did not exist there
export function fileAtCommit(repoRoot: string, commit: string, path: string) {
  try {
    return execFileSync('git', ['show', `${commit}:${path}`], {
      cwd: repoRoot,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore']
    });
  } catch {
    return undefined;
  }
}

// No context lines, so every hunk covers exactly the lines that changed
export function zeroContextDiff(repoRoot: string, since: string, path: string) {
  // A diff driver or forced colour would hide the @@ hunk headers
  return gitRaw(repoRoot, [
    'diff',
    '-U0',
    '--no-color',
    '--no-ext-diff',
    '--no-renames',
    since,
    '--',
    path
  ]);
}

// The diff the update run reads. Untracked files have none, the run reads
// them whole.
export function sourceDiff(repoRoot: string, since: string, files: string[]) {
  return files.length === 0
    ? ''
    : git(repoRoot, ['diff', '--no-renames', since, '--', ...files]);
}
