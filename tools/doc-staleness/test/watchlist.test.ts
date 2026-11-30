import assert from 'node:assert/strict';
import { join } from 'node:path';
import { describe, test } from 'node:test';

import { loadManifest } from '../src/manifest.ts';
import { createFsRepo, REPO_ROOT } from '../src/repo.ts';
import { computeSourceSet, describeSourceSet } from '../src/source-set.ts';

// Runs against the real code of adding a symbol to the watchlist
const manifest = loadManifest(join(REPO_ROOT, 'docs/watchlist/manifest.json'));

const WATCHLIST = 'apps/client/src/app/components/home-watchlist';

describe('watchlist manifest', () => {
  const entries = describeSourceSet(
    computeSourceSet(createFsRepo(REPO_ROOT), manifest)
  );
  const byFile = new Map(entries.map((e) => [e.file, e]));

  test('finds the dialog and its template from the host', () => {
    for (const file of [
      'create-watchlist-item-dialog/create-watchlist-item-dialog.component.ts',
      'create-watchlist-item-dialog/create-watchlist-item-dialog.html',
      'home-watchlist.service.ts'
    ]) {
      assert.equal(byFile.get(`${WATCHLIST}/${file}`)?.mode, 'full', file);
    }
  });

  test('includes the add button and the create route', () => {
    assert.equal(
      byFile.get(`${WATCHLIST}/home-watchlist.component.ts`)?.mode,
      'full'
    );
    assert.equal(byFile.get(`${WATCHLIST}/home-watchlist.html`)?.mode, 'full');
    assert.equal(
      byFile.get('apps/client/src/app/pages/home/home-page.routes.ts')?.mode,
      'full'
    );
  });

  test('holds the request contract and no server code', () => {
    assert.equal(
      byFile.get('libs/common/src/lib/dtos/create-watchlist-item.dto.ts')
        ?.mode,
      'full'
    );
    assert.deepEqual(
      byFile.get('libs/ui/src/lib/services/data.service.ts')?.parts,
      ['member:DataService.postWatchlistItem']
    );
    assert.deepEqual(
      entries.filter((e) => e.file.startsWith('apps/api/')),
      []
    );
  });
});
