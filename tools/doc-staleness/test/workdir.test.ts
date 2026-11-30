import assert from 'node:assert/strict';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, test } from 'node:test';

import { copyDocsBack, writeWorkDir } from '../src/workdir.ts';

describe('run folder', () => {
  let repo: string;
  let work: string;
  const docs = ['docs/f/analyst.md', 'docs/f/analyst.quotes.json'];

  beforeEach(() => {
    repo = mkdtempSync(join(tmpdir(), 'workdir-repo-'));
    work = mkdtempSync(join(tmpdir(), 'workdir-run-'));
  });

  afterEach(() => {
    rmSync(repo, { force: true, recursive: true });
    rmSync(work, { force: true, recursive: true });
  });

  test('writes each input file at its path and makes the doc folders', () => {
    writeWorkDir(
      work,
      new Map([['app/f/host.ts', 'export class Host {}\n']]),
      docs
    );

    assert.equal(
      readFileSync(join(work, 'app/f/host.ts'), 'utf8'),
      'export class Host {}\n'
    );
    assert.ok(existsSync(join(work, 'docs/f')));
  });

  test('copies the docs the run wrote into the repo', () => {
    writeWorkDir(work, new Map(), docs);
    writeFileSync(join(work, 'docs/f/analyst.md'), '# New\n');
    writeFileSync(join(work, 'docs/f/analyst.quotes.json'), '[]\n');

    copyDocsBack(work, repo, docs);

    assert.equal(
      readFileSync(join(repo, 'docs/f/analyst.md'), 'utf8'),
      '# New\n'
    );
    assert.equal(
      readFileSync(join(repo, 'docs/f/analyst.quotes.json'), 'utf8'),
      '[]\n'
    );
  });

  test('a doc missing from the run folder is removed from the repo', () => {
    writeWorkDir(work, new Map(), docs);
    copyDocsBack(work, repo, docs);
    writeFileSync(join(work, 'docs/f/analyst.md'), '# New\n');
    copyDocsBack(work, repo, docs);
    rmSync(join(work, 'docs/f/analyst.md'));

    copyDocsBack(work, repo, docs);

    assert.equal(existsSync(join(repo, 'docs/f/analyst.md')), false);
  });
});
