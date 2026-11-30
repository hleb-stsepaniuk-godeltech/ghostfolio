import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { checkManifest, recordState } from '../src/check.ts';
import { parseManifest } from '../src/manifest.ts';
import { edit, makeManifest, makeRepo } from './fixture.ts';

describe('check', () => {
  test('reports a manifest that was never recorded as stale', () => {
    const result = checkManifest(makeRepo(), makeManifest());

    assert.equal(result.ok, false);
    assert.deepEqual(result.problems, [
      { kind: 'stale', message: 'never recorded' }
    ]);
  });

  test('is fresh right after record', () => {
    const repo = makeRepo();
    const manifest = recordState(repo, makeManifest(), 'abc123');

    assert.equal(manifest.recorded.verifiedCommit, 'abc123');
    assert.deepEqual(checkManifest(repo, manifest), {
      id: 'feature',
      ok: true,
      problems: []
    });
  });

  test('names the source change', () => {
    const manifest = recordState(makeRepo(), makeManifest(), 'abc123');
    const changed = makeRepo(
      edit('lib/services/data.service.ts', 'return id;', 'return 1;')
    );

    assert.deepEqual(checkManifest(changed, manifest).problems, [
      { kind: 'stale', message: 'source set changed since abc123' }
    ]);
  });

  test('names the prompt change', () => {
    const manifest = recordState(makeRepo(), makeManifest(), 'abc123');
    const changed = makeRepo({ 'prompts/regen.md': 'new prompt' });

    assert.deepEqual(checkManifest(changed, manifest).problems, [
      {
        kind: 'stale',
        message: 'regen prompt or doc rules changed since abc123'
      }
    ]);
  });

  test('reports doc problems next to staleness', () => {
    const manifest = recordState(makeRepo(), makeManifest(), 'abc123');
    const renamed = makeRepo(
      edit(
        'app/feature/dialog/dialog.component.ts',
        'public submit(',
        'public save('
      )
    );

    assert.deepEqual(checkManifest(renamed, manifest).problems, [
      { kind: 'stale', message: 'source set changed since abc123' },
      {
        doc: 'docs/feature/developer.md',
        kind: 'citation',
        line: 5,
        message:
          "'GfDialogComponent.submit' not found in app/feature/dialog/dialog.component.ts"
      }
    ]);
  });

  test('fails a doc whose quote is not in the cited symbol', () => {
    const repo = makeRepo({
      'docs/feature/analyst.quotes.json': JSON.stringify([
        {
          label: 'dialog-html',
          quote: 'formControlName="fee"',
          row: 'ACT-01',
          symbol: 'quantity'
        }
      ])
    });

    assert.deepEqual(
      checkManifest(repo, makeManifest(), { docsOnly: true }).problems,
      [
        {
          doc: 'docs/feature/analyst.md',
          kind: 'quote',
          line: 7,
          message:
            'quote "formControlName="fee"" of ACT-01 not found in quantity (app/feature/dialog/dialog.html)'
        }
      ]
    );
  });

  test('reports a source set that cannot be computed as an error', () => {
    const manifest = recordState(makeRepo(), makeManifest(), 'abc123');
    const broken = makeRepo({
      'app/feature/dialog/types.ts': `import { X } from '@lib/missing';\n`
    });

    const [problem] = checkManifest(broken, manifest).problems;

    assert.equal(problem.kind, 'error');
    assert.match(problem.message, /Cannot resolve '@lib\/missing'/);
  });
});

describe('manifest', () => {
  test('round-trips a valid manifest', () => {
    const manifest = makeManifest();

    assert.deepEqual(
      parseManifest(JSON.stringify(manifest), 'm.json'),
      manifest
    );
  });

  test('rejects a manifest without both doc owners', () => {
    const manifest = makeManifest({
      docs: [{ owner: 'analyst', path: 'docs/a.md' }]
    });

    assert.throws(
      () => parseManifest(JSON.stringify(manifest), 'm.json'),
      /m.json: docs needs one analyst doc and one developer doc/
    );
  });

  test('rejects a missing field', () => {
    const { entry: _entry, ...rest } = makeManifest();

    assert.throws(
      () => parseManifest(JSON.stringify(rest), 'm.json'),
      /m.json: entry must be a string/
    );
  });

  test('rejects an entry outside the root', () => {
    const manifest = makeManifest({ entry: 'lib/permissions.ts' });

    assert.throws(
      () => parseManifest(JSON.stringify(manifest), 'm.json'),
      /m.json: entry must be inside root/
    );
  });
});
