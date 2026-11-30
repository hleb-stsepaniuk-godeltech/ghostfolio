import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { checkQuotes, citationKeys, quotePath } from '../src/quotes.ts';
import { CitationResolver } from '../src/resolvers.ts';
import { edit, makeRepo } from './fixture.ts';

const ANALYST = 'docs/feature/analyst.md';
const QUOTES = 'docs/feature/analyst.quotes.json';
const PERM = '[perm]: ../../lib/permissions.ts';
const HTML = '[dialog-html]: ../../app/feature/dialog/dialog.html';

const table = (...rows: string[]) =>
  [
    '## Rules',
    '',
    '| ID | Rule | Source |',
    '| --- | --- | --- |',
    ...rows
  ].join('\n');

const doc = (body: string, ...definitions: string[]) =>
  `# Feature\n\n${body}\n\n${(definitions.length > 0 ? definitions : [PERM]).join('\n')}\n`;

const entry = (row: string, symbol: string, label: string, quote: string) => ({
  label,
  quote,
  row,
  symbol
});

function check(
  markdown: string,
  quotes: unknown[] | string | null,
  changes: Record<string, string> = {}
) {
  const repo = makeRepo({
    ...changes,
    [ANALYST]: markdown,
    [QUOTES]:
      quotes === null
        ? null
        : typeof quotes === 'string'
          ? quotes
          : JSON.stringify(quotes)
  });

  return checkQuotes(repo, new CitationResolver(repo), {
    owner: 'analyst',
    path: ANALYST
  }).map(({ line, message }) => ({ line, message }));
}

const ROW = table(
  '| ACT-01 | Create needs the permission. | [hasPermission][perm] |'
);

describe('quotePath', () => {
  test('sits next to the doc', () => {
    assert.equal(quotePath('docs/a/analyst.md'), 'docs/a/analyst.quotes.json');
  });
});

describe('citationKeys', () => {
  test('a table row is keyed by its first cell, without code or emphasis marks', () => {
    const markdown = doc(
      [
        '| File | Role | Source |',
        '| --- | --- | --- |',
        '| `lib/permissions.ts` | Decides access. | [hasPermission][perm] |',
        '| **Quantity¹** | Shown. | [hasPermission][perm] |'
      ].join('\n')
    );

    assert.deepEqual(
      citationKeys(markdown, ANALYST).map(({ label, row, symbol }) => ({
        label,
        row,
        symbol
      })),
      [
        { label: 'perm', row: 'lib/permissions.ts', symbol: 'hasPermission' },
        { label: 'perm', row: 'Quantity¹', symbol: 'hasPermission' }
      ]
    );
  });

  test('a numbered list item is keyed by its number', () => {
    const markdown = doc(
      '## Lifecycle flow\n\n1. Opens.\n2. Checks. [hasPermission][perm]'
    );

    assert.deepEqual(
      citationKeys(markdown, ANALYST).map(({ row }) => row),
      ['2']
    );
  });

  test('a branch paragraph is keyed by its label', () => {
    const markdown = doc(
      '## Flow\n\n**2a. The user has no right.** Nothing opens. [hasPermission][perm]'
    );

    assert.deepEqual(
      citationKeys(markdown, ANALYST).map(({ row }) => row),
      ['2a']
    );
  });

  test('other prose is keyed by its heading', () => {
    const markdown = doc(
      '## Tests\n\n- One case. [hasPermission][perm]\n\nMore text. [hasPermission][perm]'
    );

    assert.deepEqual(
      citationKeys(markdown, ANALYST).map(({ row }) => row),
      ['Tests', 'Tests']
    );
  });

  test('a link to a doc is no citation', () => {
    const markdown = doc('See [the rules][rules].', '[rules]: ../doc-rules.md');

    assert.deepEqual(citationKeys(markdown, ANALYST), []);
  });
});

describe('checkQuotes', () => {
  test('passes when every citation has an entry whose quote is in the symbol once', () => {
    assert.deepEqual(
      check(doc(ROW), [
        entry('ACT-01', 'hasPermission', 'perm', 'return true;')
      ]),
      []
    );
  });

  test('the fixture docs pass', () => {
    const repo = makeRepo();
    const resolver = new CitationResolver(repo);

    for (const owner of ['analyst', 'developer'] as const) {
      assert.deepEqual(
        checkQuotes(repo, resolver, {
          owner,
          path: `docs/feature/${owner}.md`
        }),
        []
      );
    }
  });

  test('a citation without an entry fails on its line', () => {
    assert.deepEqual(check(doc(ROW), []), [
      {
        line: 7,
        message:
          'citation [hasPermission][perm] in ACT-01 has no entry in docs/feature/analyst.quotes.json'
      }
    ]);
  });

  test('a missing quote file fails every citation', () => {
    assert.deepEqual(check(doc(ROW), null), [
      {
        line: 7,
        message:
          'citation [hasPermission][perm] in ACT-01 has no entry in docs/feature/analyst.quotes.json'
      }
    ]);
  });

  test('an entry without a citation fails', () => {
    assert.deepEqual(
      check(doc(ROW), [
        entry('ACT-01', 'hasPermission', 'perm', 'return true;'),
        entry('ACT-02', 'hasPermission', 'perm', 'return true;')
      ]),
      [
        {
          line: undefined,
          message:
            'entry ACT-02 [hasPermission][perm] matches no citation in docs/feature/analyst.md'
        }
      ]
    );
  });

  test('a quote that is not in the cited symbol fails', () => {
    assert.deepEqual(
      check(doc(ROW), [
        entry('ACT-01', 'hasPermission', 'perm', 'return false;')
      ]),
      [
        {
          line: 7,
          message:
            'quote "return false;" of ACT-01 not found in hasPermission (lib/permissions.ts)'
        }
      ]
    );
  });

  test('a quote from another symbol of the same file fails', () => {
    assert.deepEqual(
      check(doc(ROW), [
        entry('ACT-01', 'hasPermission', 'perm', "create: 'create'")
      ]),
      [
        {
          line: 7,
          message: `quote "create: 'create'" of ACT-01 not found in hasPermission (lib/permissions.ts)`
        }
      ]
    );
  });

  test('a quote that matches twice fails', () => {
    const twice = edit(
      'lib/permissions.ts',
      'return true;',
      'if (x) { return true; }\n  return true;'
    );

    assert.deepEqual(
      check(
        doc(ROW),
        [entry('ACT-01', 'hasPermission', 'perm', 'return true;')],
        twice
      ),
      [
        {
          line: 7,
          message:
            'quote "return true;" of ACT-01 matches 2 times in hasPermission (lib/permissions.ts), quote a longer piece'
        }
      ]
    );
  });

  test('whitespace does not count, so a quote on one line matches code split over lines', () => {
    const split = edit(
      'lib/permissions.ts',
      'return true;',
      'return (\n    true\n  );'
    );

    assert.deepEqual(
      check(
        doc(ROW),
        [entry('ACT-01', 'hasPermission', 'perm', 'return (true);')],
        split
      ),
      []
    );
  });

  test('a template quote counts a shared ancestor once', () => {
    const markdown = doc(
      table(
        '| ACT-01 | Quantity is hidden for valuables. | [quantity][dialog-html] |'
      ),
      HTML
    );

    assert.deepEqual(
      check(markdown, [
        entry('ACT-01', 'quantity', 'dialog-html', 'formControlName="quantity"')
      ]),
      []
    );
  });

  test('labels match without regard to case', () => {
    assert.deepEqual(
      check(doc(ROW), [
        entry('ACT-01', 'hasPermission', 'PERM', 'return true;')
      ]),
      []
    );
  });

  test('a retired row needs no entry', () => {
    const markdown = doc(
      table(
        '| ACT-01 | Create needs the permission. | [hasPermission][perm] |',
        '| ACT-02 | Retired: merged into ACT-01. | |'
      )
    );

    assert.deepEqual(
      check(markdown, [
        entry('ACT-01', 'hasPermission', 'perm', 'return true;')
      ]),
      []
    );
  });

  test('a broken citation is left to the citation check', () => {
    const markdown = doc(
      table('| ACT-01 | Create needs the permission. | [isAllowed][perm] |')
    );

    assert.deepEqual(
      check(markdown, [entry('ACT-01', 'isAllowed', 'perm', 'return true;')]),
      []
    );
  });

  test('two entries for one citation fail', () => {
    assert.deepEqual(
      check(doc(ROW), [
        entry('ACT-01', 'hasPermission', 'perm', 'return true;'),
        entry('ACT-01', 'hasPermission', 'perm', 'return true')
      ]),
      [
        {
          line: undefined,
          message:
            'entry ACT-01 [hasPermission][perm] is in docs/feature/analyst.quotes.json twice'
        }
      ]
    );
  });

  test('a file that is not a JSON array of entries fails once', () => {
    assert.deepEqual(check(doc(ROW), '{"row": 1}'), [
      {
        line: undefined,
        message:
          'docs/feature/analyst.quotes.json must be a JSON array of {row, symbol, label, quote} with non-empty strings'
      }
    ]);
    assert.equal(check(doc(ROW), '[oops').length, 1);
  });

  test('an empty quote fails the file', () => {
    assert.equal(
      check(doc(ROW), [entry('ACT-01', 'hasPermission', 'perm', '  ')]).length,
      1
    );
  });
});
