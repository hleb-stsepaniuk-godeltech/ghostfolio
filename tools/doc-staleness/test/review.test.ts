import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import type { FileChange } from '../src/git.ts';
import { CitationResolver } from '../src/resolvers.ts';
import {
  assessReview,
  citationTouched,
  docItems,
  parseChangedLines,
  REVIEW_SCHEMA,
  reviewArgs,
  reviewItems,
  verifiedCommitIn,
  selectItems,
  type ReviewConfig
} from '../src/review.ts';
import { BASE_FILES, edit, makeManifest, makeRepo } from './fixture.ts';

const DOC = 'docs/feature/analyst.md';
const MARKDOWN = `# Feature

Intro paragraph that spans
two lines.

## Flow

1. The user opens the dialog. [ACT-01]
2. The user saves. [ACT-03]

## Rules

| ID | Rule | Source |
| --- | --- | --- |
| ACT-01 | Quantity is hidden for valuables. | [quantity][dialog-html] |
| ACT-02 | Retired: merged into ACT-01. | |
| ACT-03 | Submit sends the buy type. | [GfDialogComponent.submit][dialog] |

[dialog-html]: ../../app/feature/dialog/dialog.html
[dialog]: ../../app/feature/dialog/dialog.component.ts
`;

const items = docItems(DOC, MARKDOWN);
const byId = (id: string) => items.find((item) => item.id === id)!;

describe('docItems', () => {
  test('one item per paragraph, list item and live table row', () => {
    assert.deepEqual(
      items.map(({ id }) => id),
      [`${DOC}:3`, `${DOC}:8`, `${DOC}:9`, `${DOC}:15`, `${DOC}:17`]
    );
  });

  test('skips headings, table headers and retired rows', () => {
    assert.ok(!items.some(({ text }) => text.startsWith('#')));
    assert.ok(!items.some(({ text }) => text.includes('Retired')));
    assert.ok(!items.some(({ text }) => text.startsWith('| ID')));
  });

  test('a wrapped paragraph covers all its lines', () => {
    assert.equal(byId(`${DOC}:3`).endLine, 4);
  });

  test('a table row keeps its raw line, row ID and citations', () => {
    const row = byId(`${DOC}:17`);

    assert.equal(row.rowId, 'ACT-03');
    assert.ok(row.text.startsWith('| ACT-03 |'));
    assert.deepEqual(row.citations, [
      {
        file: 'app/feature/dialog/dialog.component.ts',
        locator: 'GfDialogComponent.submit'
      }
    ]);
  });

  test('a row counts the definition lines of the labels it cites', () => {
    assert.deepEqual(byId(`${DOC}:17`).contextLines, [13, 14, 20]);
  });

  test('a flow step lists the rows it references', () => {
    assert.deepEqual(byId(`${DOC}:8`).refs, ['ACT-01']);
  });
});

describe('parseChangedLines', () => {
  test('reads the new side of every hunk, and both sides of a deletion', () => {
    const diff = `diff --git a/x.md b/x.md
--- a/x.md
+++ b/x.md
@@ -3 +3,2 @@ heading
-old
+new
+newer
@@ -10,2 +12 @@
-gone
-gone
+kept
@@ -20 +20,0 @@
-deleted only
`;

    assert.deepEqual(
      [...parseChangedLines(diff)].sort((a, b) => a - b),
      [3, 4, 12, 20, 21]
    );
  });
});

describe('selectItems', () => {
  const none = () => false;

  test('full mode requires every item', () => {
    const required = selectItems(items, { full: true });

    assert.equal(required.length, items.length);
    assert.ok(required.every(({ reason }) => reason === 'full'));
  });

  test('pr mode requires items on changed lines', () => {
    const required = selectItems(items, {
      changedLines: { [DOC]: new Set([4]) },
      isTouched: none
    });

    assert.deepEqual(
      required.map(({ id, reason }) => [id, reason]),
      [[`${DOC}:3`, 'doc changed']]
    );
  });

  test('pr mode requires unchanged items whose cited code changed', () => {
    const required = selectItems(items, {
      changedLines: {},
      isTouched: ({ locator }) => locator === 'GfDialogComponent.submit'
    });

    assert.deepEqual(
      required.map(({ id, reason }) => [id, reason]),
      [
        [`${DOC}:9`, 'references ACT-03'],
        [`${DOC}:17`, 'cited code changed']
      ]
    );
  });

  test('a new doc counts as changed throughout', () => {
    const required = selectItems(items, {
      changedLines: { [DOC]: 'all' },
      isTouched: none
    });

    assert.equal(required.length, items.length);
  });

  test('a deletion requires the items around it', () => {
    const required = selectItems(items, {
      changedLines: { [DOC]: parseChangedLines('@@ -9,2 +8,0 @@\n-a\n-b\n') },
      isTouched: none
    });

    assert.deepEqual(
      required.map(({ id }) => id),
      [`${DOC}:8`, `${DOC}:9`]
    );
  });

  test('a changed table header requires every row of the table', () => {
    const required = selectItems(items, {
      changedLines: { [DOC]: new Set([13]) },
      isTouched: none
    });

    assert.deepEqual(
      required.map(({ id }) => id),
      [`${DOC}:8`, `${DOC}:9`, `${DOC}:15`, `${DOC}:17`]
    );
  });

  test('a changed definition requires every row that cites its label', () => {
    const required = selectItems(items, {
      changedLines: { [DOC]: new Set([20]) },
      isTouched: none
    });

    assert.deepEqual(
      required.map(({ id }) => id),
      [`${DOC}:9`, `${DOC}:17`]
    );
  });

  test('nothing changed, nothing required', () => {
    assert.deepEqual(
      selectItems(items, { changedLines: {}, isTouched: none }),
      []
    );
  });
});

describe('citationTouched', () => {
  const submit = {
    file: 'app/feature/dialog/dialog.component.ts',
    locator: 'GfDialogComponent.submit'
  };
  const constructorCitation = {
    ...submit,
    locator: 'GfDialogComponent.constructor'
  };
  const touched = (
    current: Record<string, string | null>,
    changes: Record<string, 'added' | 'deleted' | 'modified'>
  ) =>
    citationTouched(
      new CitationResolver(makeRepo(current)),
      new CitationResolver(makeRepo()),
      new Map(Object.entries(changes))
    );

  test('a file outside the change list is untouched', () => {
    assert.equal(touched({}, {})(submit), false);
  });

  test('a changed symbol is touched, another symbol in the file is not', () => {
    const check = touched(
      edit('app/feature/dialog/dialog.component.ts', 'Type.BUY', 'Type.SELL'),
      { 'app/feature/dialog/dialog.component.ts': 'modified' }
    );

    assert.equal(check(submit), true);
    assert.equal(check(constructorCitation), false);
  });

  test('a symbol that no longer resolves is touched', () => {
    const check = touched(
      edit('app/feature/dialog/dialog.component.ts', 'submit(', 'save('),
      { 'app/feature/dialog/dialog.component.ts': 'modified' }
    );

    assert.equal(check(submit), true);
  });

  test('an added or deleted file is touched', () => {
    assert.equal(
      touched(
        {},
        { 'app/feature/dialog/dialog.component.ts': 'added' }
      )(submit),
      true
    );
  });
});

describe('reviewItems', () => {
  const DIALOG = 'app/feature/dialog/dialog.component.ts';
  const recorded = {
    promptHash: 'p',
    sourceHash: 's',
    verifiedCommit: 'base123'
  };
  const git = (
    changes: FileChange[],
    docDiffs: Record<string, string> = {},
    newDocs: string[] = []
  ) => ({
    changesSince: () => changes,
    docDiff: (_since: string, path: string) => docDiffs[path] ?? '',
    fileAtCommit: (_since: string, path: string) =>
      newDocs.includes(path) ? undefined : (BASE_FILES[path] ?? undefined)
  });

  test('full when asked, or when the manifest was never recorded', () => {
    const repo = makeRepo();
    const asked = reviewItems(repo, makeManifest({ recorded }), true, git([]));
    const never = reviewItems(repo, makeManifest(), false, git([]));

    assert.equal(asked.mode, 'full');
    assert.equal(never.mode, 'full');
    assert.equal(never.base, null);
    assert.equal(asked.required.length, asked.total);
    assert.ok(asked.total > 0);
  });

  test('a missing doc is an error, never an empty review', () => {
    assert.throws(
      () =>
        reviewItems(
          makeRepo({ 'docs/feature/analyst.md': null }),
          makeManifest({ recorded }),
          true,
          git([])
        ),
      /docs\/feature\/analyst\.md not found/
    );
  });

  test('pr mode with nothing changed requires nothing', () => {
    const result = reviewItems(
      makeRepo(),
      makeManifest({ recorded }),
      false,
      git([])
    );

    assert.equal(result.mode, 'pr');
    assert.equal(result.base, 'base123');
    assert.deepEqual(result.required, []);
  });

  test('pr mode requires the unchanged row whose cited symbol changed', () => {
    const result = reviewItems(
      makeRepo(edit(DIALOG, 'Type.BUY', 'Type.SELL')),
      makeManifest({ recorded }),
      false,
      git([{ file: DIALOG, status: 'modified' }])
    );

    assert.deepEqual(
      result.required.map(({ id, reason }) => [id, reason]),
      [['docs/feature/developer.md:5', 'cited code changed']]
    );
  });

  // In CI, record moves the verified commit before the review runs, so the
  // review is given the one from before the regen
  test('an explicit base overrides the verified commit', () => {
    const asked: string[] = [];
    const result = reviewItems(
      makeRepo(edit(DIALOG, 'Type.BUY', 'Type.SELL')),
      makeManifest({ recorded: { ...recorded, verifiedCommit: 'head456' } }),
      false,
      {
        ...git([{ file: DIALOG, status: 'modified' }]),
        changesSince: (since) => {
          asked.push(since);

          return [{ file: DIALOG, status: 'modified' }];
        }
      },
      'base123'
    );

    assert.equal(result.mode, 'pr');
    assert.equal(result.base, 'base123');
    assert.deepEqual(asked, ['base123']);
    assert.deepEqual(
      result.required.map(({ reason }) => reason),
      ['cited code changed']
    );
  });

  test('an explicit null base, a doc never verified before, is full', () => {
    const result = reviewItems(
      makeRepo(),
      makeManifest({ recorded }),
      false,
      git([]),
      null
    );

    assert.equal(result.mode, 'full');
    assert.equal(result.base, null);
    assert.equal(result.required.length, result.total);
  });

  test('pr mode requires changed doc lines, and all of a new doc', () => {
    const result = reviewItems(
      makeRepo(),
      makeManifest({ recorded }),
      false,
      git([], { 'docs/feature/analyst.md': '@@ -7 +7 @@\n-a\n+b\n' }, [
        'docs/feature/developer.md'
      ])
    );

    assert.deepEqual(
      result.required.map(({ id, reason }) => [id, reason]),
      [
        ['docs/feature/analyst.md:7', 'doc changed'],
        ['docs/feature/developer.md:5', 'doc changed']
      ]
    );
  });
});

describe('assessReview', () => {
  const required = selectItems(items, { full: true });
  const all = required.map(({ id }) => id);

  test('clean when every required item is checked and nothing is unsupported', () => {
    const result = assessReview(required, {
      checked: all,
      notes: [],
      unsupported: []
    });

    assert.equal(result.ok, true);
    assert.deepEqual(result.problems, []);
  });

  test('fails on a missing required item, even with no problems reported', () => {
    const result = assessReview(required, {
      checked: all.slice(1),
      notes: [],
      unsupported: []
    });

    assert.equal(result.ok, false);
    assert.deepEqual(result.missing, [all[0]]);
  });

  test('fails on an unsupported claim', () => {
    const claim = {
      claim: 'Quantity is preset',
      code: 'app/feature/dialog/dialog.html quantity',
      item: all[0],
      reason: 'hidden, so forced'
    };
    const result = assessReview(required, {
      checked: all,
      notes: [],
      unsupported: [claim]
    });

    assert.equal(result.ok, false);
    assert.deepEqual(result.unsupported, [claim]);
  });

  test('fails on output that does not match the schema', () => {
    const result = assessReview(required, { checked: 'all' });

    assert.equal(result.ok, false);
    assert.match(result.problems[0], /schema/);
  });

  test('fails on an unsupported claim without a reason or code reference', () => {
    const result = assessReview(required, {
      checked: all,
      notes: [],
      unsupported: [{ claim: 'x', code: '', item: all[0], reason: 'y' }]
    });

    assert.equal(result.ok, false);
    assert.match(result.problems[0], /schema/);
  });
});

describe('reviewArgs', () => {
  const config: ReviewConfig = {
    allowedTools: ['Read', 'Grep'],
    model: 'claude-sonnet-5-5',
    modelEnv: 'DOC_REVIEW_MODEL'
  };

  test('runs the review command read-only with the schema', () => {
    const args = reviewArgs(config, 'feature', true, {});

    assert.deepEqual(args.slice(0, 4), [
      '-p',
      '/review-docs feature --full',
      '--model',
      'claude-sonnet-5-5'
    ]);
    assert.equal(
      args[args.indexOf('--json-schema') + 1],
      JSON.stringify(REVIEW_SCHEMA)
    );
    assert.deepEqual(args.slice(args.indexOf('--allowedTools') + 1), [
      'Read',
      'Grep'
    ]);
    assert.ok(!args.some((arg) => /^(Edit|Write)/.test(arg)));
    // Per-turn usage, for the peak context
    assert.equal(args[args.indexOf('--output-format') + 1], 'stream-json');
    assert.ok(args.includes('--verbose'));
  });

  test('pr mode passes no flag, the env overrides the model', () => {
    const args = reviewArgs(config, 'feature', false, {
      DOC_REVIEW_MODEL: ' claude-opus-5-5 '
    });

    assert.equal(args[1], '/review-docs feature');
    assert.equal(args[3], 'claude-opus-5-5');
  });

  // The reviewer lists its items itself, so it must use the same base
  test('an explicit base reaches the review command', () => {
    const args = reviewArgs(config, 'feature', false, {}, 'base123');

    assert.equal(args[1], '/review-docs feature --since base123');
  });
});

describe('verifiedCommitIn', () => {
  test('reads the verified commit of a manifest', () => {
    const manifest = JSON.stringify(
      makeManifest({
        recorded: { promptHash: 'p', sourceHash: 's', verifiedCommit: 'abc' }
      })
    );

    assert.equal(verifiedCommitIn(manifest), 'abc');
  });

  test('null for a manifest that did not exist or was never recorded', () => {
    assert.equal(verifiedCommitIn(undefined), null);
    assert.equal(verifiedCommitIn(JSON.stringify(makeManifest())), null);
  });
});
