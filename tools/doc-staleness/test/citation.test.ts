import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { findCitations } from '../src/citation.ts';
import { parseMarkdown } from '../src/markdown.ts';

const DOC = 'docs/feature/developer.md';
const DEFINITIONS = [
  '[perm]: ../../lib/permissions.ts',
  '[dialog-html]: ../../app/feature/dialog/dialog.html',
  '[readme]: ../../README.md',
  '[anchored]: ../../lib/permissions.ts#L3',
  '[outside]: ../../../elsewhere/a.ts'
].join('\n');

// Citations of the first unit of a doc that ends with the definitions
function cite(text: string) {
  const { definitions, units } = parseMarkdown(`${text}\n\n${DEFINITIONS}\n`);

  return findCitations(units[0], DOC, definitions).map(
    ({ line, ...rest }) => rest
  );
}

describe('findCitations', () => {
  test('a reference link to a code file is a citation of its symbol', () => {
    assert.deepEqual(cite('See [hasPermission][perm].'), [
      {
        kind: 'citation',
        citation: { file: 'lib/permissions.ts', locator: 'hasPermission' },
        label: 'perm'
      }
    ]);
  });

  test('takes a Class.member locator and a template control', () => {
    assert.deepEqual(
      cite('[Foo.bar][perm] and [quantity][dialog-html]').map(
        (found) => found.kind === 'citation' && found.citation
      ),
      [
        { file: 'lib/permissions.ts', locator: 'Foo.bar' },
        { file: 'app/feature/dialog/dialog.html', locator: 'quantity' }
      ]
    );
  });

  test('matches labels without regard to case', () => {
    assert.equal(cite('[hasPermission][PERM]')[0].kind, 'citation');
  });

  test('reports the line of each citation', () => {
    const { definitions, units } = parseMarkdown(
      `Intro\nthen [hasPermission][perm].\n\n${DEFINITIONS}\n`
    );

    assert.equal(findCitations(units[0], DOC, definitions)[0].line, 2);
  });

  test('ignores plain text, row references and links to other files', () => {
    assert.deepEqual(
      cite('Plain [ACT-01] text, [the readme][readme], [x](http://a.b).'),
      []
    );
  });

  test('ignores a link inside a code span', () => {
    assert.deepEqual(cite('`[hasPermission][perm]`'), []);
  });

  test('rejects an undefined label', () => {
    assert.deepEqual(cite('[hasPermission][nope]'), [
      { kind: 'malformed', reason: 'link label [nope] is not defined' }
    ]);
  });

  test('rejects a line number as symbol or in the link target', () => {
    for (const text of ['[42][perm]', '[hasPermission][anchored]']) {
      const [found] = cite(text);

      assert.equal(found.kind, 'malformed', text);
      assert.match(
        found.kind === 'malformed' ? found.reason : '',
        /never line numbers/
      );
    }
  });

  test('rejects a target outside the repo', () => {
    assert.match(
      cite('[a][outside]').map((f) => f.kind === 'malformed' && f.reason)[0] ||
        '',
      /outside the repo/
    );
  });

  test('rejects an inline link to a code file', () => {
    assert.deepEqual(cite('[hasPermission](../../lib/permissions.ts)'), [
      {
        kind: 'malformed',
        reason:
          'inline link to lib/permissions.ts, cite as [symbol][label] with the label defined at the end of the doc'
      }
    ]);
  });

  test('rejects the old code span format', () => {
    for (const text of [
      '`lib/permissions.ts hasPermission "return true;"`',
      '`lib/permissions.ts:3`'
    ]) {
      const [found] = cite(text);

      assert.equal(found?.kind, 'malformed', text);
      assert.match(
        found.kind === 'malformed' ? found.reason : '',
        /cite as \[symbol\]\[label\]/
      );
    }
  });

  test('rejects a code span as link text, naming the fix', () => {
    assert.deepEqual(cite('[`hasPermission`][perm]'), [
      {
        kind: 'malformed',
        reason:
          'link text `hasPermission` is a code span, write the bare symbol'
      }
    ]);
  });

  test('an escaped bracket is not a link', () => {
    assert.deepEqual(cite('\\[hasPermission][perm]'), []);
  });

  test('rejects an absolute path or a URL as target', () => {
    const { definitions, units } = parseMarkdown(
      'See [a][abs] and [b][url].\n\n[abs]: /lib/permissions.ts\n[url]: https://github.com/o/r/blob/main/lib/permissions.ts\n'
    );

    assert.deepEqual(
      findCitations(units[0], DOC, definitions).map(
        (found) => found.kind === 'malformed' && found.reason
      ),
      [
        '/lib/permissions.ts: link a path relative to the doc',
        'https://github.com/o/r/blob/main/lib/permissions.ts: link a path relative to the doc'
      ]
    );
  });

  test('returns the label of each citation', () => {
    const { definitions, units } = parseMarkdown(
      `See [hasPermission][PERM].\n\n${DEFINITIONS}\n`
    );
    const [found] = findCitations(units[0], DOC, definitions);

    assert.equal(found.kind === 'citation' && found.label, 'perm');
  });

  test('a code span with only a path is not a citation', () => {
    assert.deepEqual(cite('`lib/permissions.ts`'), []);
  });
});

describe('parseMarkdown definitions', () => {
  test('collects definitions and leaves them out of the units', () => {
    const { definitions, units } = parseMarkdown(
      `Text.\n\n[perm]: ../../lib/permissions.ts\n[Host]: ../../app/feature/host.component.ts\n`
    );

    assert.deepEqual(definitions, [
      {
        interrupts: false,
        label: 'perm',
        line: 3,
        target: '../../lib/permissions.ts'
      },
      {
        interrupts: false,
        label: 'host',
        line: 4,
        target: '../../app/feature/host.component.ts'
      }
    ]);
    assert.deepEqual(
      units.map(({ text }) => text),
      ['Text.']
    );
  });

  test('strips angle brackets from the target', () => {
    assert.equal(
      parseMarkdown('[perm]: <../../lib/permissions.ts>\n').definitions[0]
        .target,
      '../../lib/permissions.ts'
    );
  });

  test('marks a definition with no blank line before it', () => {
    const { definitions } = parseMarkdown(
      '| A |\n| --- |\n| x |\n[a]: ../a.ts\n[b]: ../b.ts\n\nText\n[c]: ../c.ts\n'
    );

    assert.deepEqual(
      definitions.map(({ interrupts, label }) => [label, interrupts]),
      [
        ['a', true],
        ['b', false],
        ['c', true]
      ]
    );
  });

  test('a definition inside a fence is code', () => {
    assert.deepEqual(
      parseMarkdown('```\n[perm]: ../../lib/permissions.ts\n```\n').definitions,
      []
    );
  });
});
