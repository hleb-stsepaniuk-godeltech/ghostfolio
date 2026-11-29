import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { hashPrompts, hashSources } from '../src/hash.ts';
import { edit, makeManifest, makeRepo } from './fixture.ts';

const manifest = makeManifest();

function sourceHash(changes: Record<string, string | null> = {}) {
  return hashSources(makeRepo(changes), manifest);
}

const baseline = sourceHash();

describe('source hash', () => {
  test('is stable across runs', () => {
    assert.equal(sourceHash(), baseline);
    assert.match(baseline, /^[0-9a-f]{64}$/);
  });

  test('changes with any edit to a file inside the root', () => {
    assert.notEqual(
      sourceHash(edit('app/feature/dialog/types.ts', "'update'", "'clone'")),
      baseline
    );
  });

  test('changes with the template', () => {
    assert.notEqual(
      sourceHash(edit('app/feature/dialog/dialog.html', 'form', 'div')),
      baseline
    );
  });

  test('changes with an include', () => {
    assert.notEqual(
      sourceHash(edit('app/feature/routes.ts', "'create'", "'update'")),
      baseline
    );
  });

  test('ignores styles, out-of-scope paths and files the includes import', () => {
    assert.equal(
      sourceHash({
        ...edit('app/feature/dialog/dialog.scss', 'red', 'blue'),
        ...edit('app/feature/import-dialog/import.ts', 'ImportDialog', 'X'),
        ...edit(
          'app/feature/list-page.ts',
          'ListPage {}',
          'ListPage { a = 1; }'
        )
      }),
      baseline
    );
  });

  test('ignores an unused method of an injected class', () => {
    assert.equal(
      sourceHash(edit('lib/services/data.service.ts', "'unused'", "'changed'")),
      baseline
    );
  });

  test('changes with a used method of an injected class', () => {
    assert.notEqual(
      sourceHash(
        edit('lib/services/data.service.ts', 'return id;', 'return 1;')
      ),
      baseline
    );
  });

  test('hashes a class used as a value whole', () => {
    assert.notEqual(
      sourceHash(edit('lib/dtos/create.dto.ts', 'return 1;', 'return 2;')),
      baseline
    );
  });

  test('ignores declarations the feature does not import', () => {
    assert.equal(
      sourceHash({
        ...edit('lib/permissions.ts', "'create'", "'other'"),
        ...edit('lib/interfaces/other.interface.ts', 'number', 'string'),
        ...edit('lib/services/admin.service.ts', '{}', '{ a = 1; }')
      }),
      baseline
    );
  });

  test('changes with an imported declaration behind a barrel', () => {
    assert.notEqual(
      sourceHash(
        edit('lib/interfaces/activity.interface.ts', 'string', 'number')
      ),
      baseline
    );
  });

  test('changes with a used prisma enum only', () => {
    assert.notEqual(
      sourceHash(edit('prisma/schema.prisma', 'SELL', 'SELL\n  DIVIDEND')),
      baseline
    );
    assert.equal(
      sourceHash(edit('prisma/schema.prisma', 'EQUITY', 'EQUITY\n  CASH')),
      baseline
    );
  });

  test('ignores presentational code outside the root', () => {
    assert.equal(
      sourceHash({
        ...edit('ui/button/button.component.ts', "'gf-button'", "'gf-btn'"),
        ...edit('ui/i18n.ts', 'return key;', 'return "";')
      }),
      baseline
    );
  });
});

describe('prompt hash', () => {
  test('treats missing prompt files as absent', () => {
    const repo = makeRepo();

    assert.equal(hashPrompts(repo, manifest), hashPrompts(repo, manifest));
  });

  test('changes when a prompt file appears or changes', () => {
    const none = hashPrompts(makeRepo(), manifest);
    const one = hashPrompts(makeRepo({ 'prompts/rules.md': 'a' }), manifest);
    const two = hashPrompts(makeRepo({ 'prompts/rules.md': 'b' }), manifest);

    assert.notEqual(none, one);
    assert.notEqual(one, two);
  });
});
