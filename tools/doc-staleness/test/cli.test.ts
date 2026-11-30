import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';

import { REPO_ROOT } from '../src/repo.ts';

// The CLI finds the repo root from its own path, so a copy of the tool in an
// empty directory is a repo with no manifests
describe('cli with no manifests', () => {
  let root: string;

  before(() => {
    root = mkdtempSync(join(tmpdir(), 'doc-cli-'));
    cpSync(
      join(REPO_ROOT, 'tools/doc-staleness/src'),
      join(root, 'tools/doc-staleness/src'),
      { recursive: true }
    );
    cpSync(
      join(REPO_ROOT, 'tools/doc-staleness/package.json'),
      join(root, 'tools/doc-staleness/package.json')
    );
    // A junction needs no admin rights on Windows, elsewhere it is a symlink
    symlinkSync(
      join(REPO_ROOT, 'node_modules'),
      join(root, 'node_modules'),
      'junction'
    );
  });

  after(() => {
    rmSync(root, { force: true, recursive: true });
  });

  const cli = (...args: string[]) =>
    spawnSync(
      process.execPath,
      [join(root, 'tools/doc-staleness/src/cli.ts'), ...args],
      { cwd: root, encoding: 'utf8' }
    );

  test('check reports no docs', () => {
    const run = cli('check');

    assert.equal(run.status, 0, run.stderr);
    assert.equal(run.stdout.trim(), 'no docs');
  });

  test('check --json reports no results', () => {
    const run = cli('check', '--json');

    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(JSON.parse(run.stdout), { ok: true, results: [] });
  });

  test('plan without an id plans every doc, none here', () => {
    const run = cli('plan');

    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(JSON.parse(run.stdout), []);
  });
});
