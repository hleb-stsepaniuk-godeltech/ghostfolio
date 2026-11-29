import { execFileSync } from 'node:child_process';

function git(repoRoot: string, args: string[]) {
  return execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8' }).trim();
}

export function headCommit(repoRoot: string) {
  return git(repoRoot, ['rev-parse', 'HEAD']);
}

// Changes from the commit to the working tree, so uncommitted edits count
export function changedFiles(repoRoot: string, since: string) {
  const output = git(repoRoot, ['diff', '--name-only', since, '--']);

  return output === '' ? [] : output.split('\n');
}
