import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';

import { hashSources } from '../src/hash.ts';
import { loadManifest } from '../src/manifest.ts';
import { createFsRepo, REPO_ROOT } from '../src/repo.ts';
import { computeSourceSet, describeSourceSet } from '../src/source-set.ts';

// Runs against the real code of the activity dialog
const manifest = loadManifest(
  join(REPO_ROOT, 'docs/activity-dialog/manifest.json')
);

const DATA_SERVICE = 'libs/ui/src/lib/services/data.service.ts';
const DIALOG = 'apps/client/src/app/pages/portfolio/activities';

function withDataServiceChange(marker: string) {
  const original = readFileSync(join(REPO_ROOT, DATA_SERVICE), 'utf8');

  assert.ok(original.includes(marker), `${DATA_SERVICE} has no ${marker}`);

  return createFsRepo(REPO_ROOT, {
    [DATA_SERVICE]: original.replace(marker, `${marker}\n    // changed\n`)
  });
}

describe('activity dialog manifest', () => {
  const entries = describeSourceSet(
    computeSourceSet(createFsRepo(REPO_ROOT), manifest)
  );
  const byFile = new Map(entries.map((e) => [e.file, e]));

  test('finds the dialog by import and its template', () => {
    assert.equal(
      byFile.get(
        `${DIALOG}/create-or-update-activity-dialog/create-or-update-activity-dialog.component.ts`
      )?.mode,
      'full'
    );
    assert.equal(
      byFile.get(
        `${DIALOG}/create-or-update-activity-dialog/create-or-update-activity-dialog.html`
      )?.mode,
      'full'
    );
  });

  test('includes the routes but not the list page or the CSV import dialog', () => {
    assert.equal(
      byFile.get(`${DIALOG}/activities-page.routes.ts`)?.mode,
      'full'
    );
    assert.equal(byFile.has(`${DIALOG}/activities-page.component.ts`), false);
    assert.equal(
      entries.some((e) => e.file.includes('import-activities-dialog')),
      false
    );
  });

  test('narrows DataService to the members the feature calls', () => {
    const parts = byFile.get(DATA_SERVICE)?.parts ?? [];

    assert.ok(parts.includes('member:DataService.fetchActivity'));
    assert.ok(parts.includes('member:DataService.postActivity'));
    assert.ok(!parts.includes('decl:DataService'));
    assert.ok(!parts.includes('member:DataService.fetchAccounts'));
  });

  test('resolves the Type enum from the prisma schema', () => {
    assert.ok(
      byFile.get('prisma/schema.prisma')?.parts?.includes('block:Type')
    );
  });

  test('a change to an unused DataService method leaves the doc fresh', () => {
    assert.equal(
      hashSources(
        withDataServiceChange(
          'public fetchAccounts({ filters }: { filters?: Filter[] } = {}) {'
        ),
        manifest
      ),
      hashSources(createFsRepo(REPO_ROOT), manifest)
    );
  });

  test('a change to fetchActivity makes the doc stale', () => {
    assert.notEqual(
      hashSources(
        withDataServiceChange('public fetchActivity(aActivityId: string) {'),
        manifest
      ),
      hashSources(createFsRepo(REPO_ROOT), manifest)
    );
  });
});
