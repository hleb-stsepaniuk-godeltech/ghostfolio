import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { containsFragment, parseCitation } from '../src/citation.ts';

describe('parseCitation', () => {
  test('splits file, locator and fragment', () => {
    assert.deepEqual(parseCitation('lib/a.ts Foo.bar "return 1;"'), {
      kind: 'citation',
      citation: { file: 'lib/a.ts', locator: 'Foo.bar', fragment: 'return 1;' }
    });
  });

  test('runs the fragment to the last quote, so it can contain quotes', () => {
    assert.deepEqual(
      parseCitation(`app/d.html quantity "[class.d-none]="type === 'X'""`),
      {
        kind: 'citation',
        citation: {
          file: 'app/d.html',
          locator: 'quantity',
          fragment: `[class.d-none]="type === 'X'"`
        }
      }
    );
  });

  test('takes a fragment that is only quotes and spaces', () => {
    const parsed = parseCitation('lib/a.ts foo """');

    assert.equal(parsed.kind, 'citation');
    assert.equal(parsed.kind === 'citation' && parsed.citation.fragment, '"');
  });

  test('ignores code spans that do not start with a cited file', () => {
    assert.deepEqual(parseCitation('onSubmit'), { kind: 'none' });
    assert.deepEqual(parseCitation('lib/a.ts'), { kind: 'none' });
    assert.deepEqual(parseCitation('const x = "a"'), { kind: 'none' });
  });

  test('rejects a citation without a quoted fragment', () => {
    const parsed = parseCitation('lib/a.ts Foo.bar');

    assert.equal(parsed.kind, 'malformed');
    assert.match(
      parsed.kind === 'malformed' ? parsed.reason : '',
      /<file> <symbol> "<fragment>"/
    );
  });

  test('rejects a line number as locator', () => {
    for (const span of ['lib/a.ts 42 "x"', 'lib/a.ts:42 "x"', 'lib/a.ts:42']) {
      const parsed = parseCitation(span);

      assert.equal(parsed.kind, 'malformed', span);
      assert.match(
        parsed.kind === 'malformed' ? parsed.reason : '',
        /never line numbers/
      );
    }
  });

  test('rejects an empty fragment', () => {
    const parsed = parseCitation('lib/a.ts foo "  "');

    assert.equal(parsed.kind, 'malformed');
    assert.match(parsed.kind === 'malformed' ? parsed.reason : '', /empty/);
  });
});

describe('containsFragment', () => {
  test('ignores whitespace differences', () => {
    assert.equal(
      containsFragment(
        'this.form.get(\n  "type"\n)?.value',
        'form.get("type")?.value'
      ),
      true
    );
    assert.equal(containsFragment('a  b', 'a\nb'), true);
  });

  test('fails on other differences', () => {
    assert.equal(containsFragment('return 1;', 'return 2;'), false);
  });
});
