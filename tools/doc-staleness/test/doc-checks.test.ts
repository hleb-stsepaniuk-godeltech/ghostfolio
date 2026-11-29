import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { checkDoc } from '../src/doc-checks.ts';
import { CitationResolver } from '../src/resolvers.ts';
import { edit, makeRepo } from './fixture.ts';

const ANALYST = 'docs/feature/analyst.md';
const DEVELOPER = 'docs/feature/developer.md';
const CITE = '`lib/permissions.ts hasPermission "return true;"`';

function check(
  owner: 'analyst' | 'developer',
  markdown?: string,
  changes: Record<string, string> = {}
) {
  const path = owner === 'analyst' ? ANALYST : DEVELOPER;
  const repo = makeRepo(
    markdown === undefined ? changes : { ...changes, [path]: markdown }
  );

  return checkDoc(repo, new CitationResolver(repo), { owner, path });
}

function table(...rows: string[]) {
  return ['| ID | Rule | Source |', '| --- | --- | --- |', ...rows, ''].join(
    '\n'
  );
}

describe('citations', () => {
  test('the fixture docs pass', () => {
    assert.deepEqual(check('analyst'), []);
    assert.deepEqual(check('developer'), []);
  });

  test('a citation to a renamed method fails with the doc, the line and the reason', () => {
    const renamed = edit(
      'app/feature/dialog/dialog.component.ts',
      'public submit(',
      'public save('
    );

    assert.deepEqual(check('developer', undefined, renamed), [
      {
        doc: DEVELOPER,
        kind: 'citation',
        line: 5,
        message:
          "'GfDialogComponent.submit' not found in app/feature/dialog/dialog.component.ts"
      }
    ]);
  });

  test('a fragment missing from the span fails', () => {
    const [problem] = check(
      'developer',
      'Text.\n\nSee `lib/permissions.ts hasPermission "return false;"`.\n'
    );

    assert.deepEqual(problem, {
      doc: DEVELOPER,
      kind: 'citation',
      line: 3,
      message:
        'fragment "return false;" not found in hasPermission (lib/permissions.ts)'
    });
  });

  describe('a fragment that matches more than once', () => {
    const twice = edit(
      'lib/permissions.ts',
      '  return true;',
      '  if (isAdmin()) {\n    return true;\n  }\n\n  return true;'
    );

    test('fails and asks for a longer fragment', () => {
      assert.deepEqual(
        check(
          'developer',
          'Text.\n\nSee `lib/permissions.ts hasPermission "return true;"`.\n',
          twice
        ),
        [
          {
            doc: DEVELOPER,
            kind: 'citation',
            line: 3,
            message:
              'fragment "return true;" matches 2 times in hasPermission (lib/permissions.ts), quote a longer fragment'
          }
        ]
      );
    });

    test('passes once it is long enough to match once', () => {
      assert.deepEqual(
        check(
          'developer',
          'See `lib/permissions.ts hasPermission "}  return true;"`.\n',
          twice
        ),
        []
      );
    });

    test('an element inside its label counts once', () => {
      const labelled = edit(
        'app/feature/dialog/dialog.html',
        '<input formControlName="comment" />',
        '<label>Note <input formControlName="comment" /></label>'
      );

      assert.deepEqual(
        check(
          'developer',
          'See `app/feature/dialog/dialog.html comment "formControlName="comment""`.\n',
          labelled
        ),
        []
      );
    });

    describe('a locator with several elements', () => {
      const twoCancels = edit(
        'app/feature/dialog/dialog.html',
        '<button type="button" (click)="cancel()">Cancel</button>',
        '<button type="button" (click)="cancel()">Cancel</button>\n  <a (click)="cancel()">Back</a>'
      );

      test('counts an ancestor they share once', () => {
        assert.deepEqual(
          check(
            'developer',
            'See `app/feature/dialog/dialog.html cancel "<form [formGroup]="form""`.\n',
            twoCancels
          ),
          []
        );
      });

      test('counts a fragment in each element', () => {
        assert.match(
          check(
            'developer',
            'See `app/feature/dialog/dialog.html cancel "(click)="cancel()""`.\n',
            twoCancels
          )[0].message,
          /matches 2 times/
        );
      });
    });

    test('counts matches that overlap', () => {
      const repeated = edit(
        'lib/permissions.ts',
        'return true;',
        'return "aaa";'
      );

      assert.match(
        check(
          'developer',
          'See `lib/permissions.ts hasPermission "aa"`.\n',
          repeated
        )[0].message,
        /matches 2 times/
      );
    });
  });

  test('a fragment elsewhere in the file but outside the symbol fails', () => {
    const [problem] = check(
      'developer',
      '`lib/permissions.ts hasPermission "create: \'create\'"`\n'
    );

    assert.equal(problem.kind, 'citation');
    assert.match(problem.message, /not found in hasPermission/);
  });

  test('a fragment only in an ancestor wrapper passes for a template element', () => {
    assert.deepEqual(
      check(
        'developer',
        '`app/feature/dialog/dialog.html quantity "@if (mode === \'create\')"`\n'
      ),
      []
    );
  });

  test('a malformed citation fails', () => {
    const [problem] = check('developer', 'See `lib/permissions.ts:3`.\n');

    assert.equal(problem.kind, 'citation');
    assert.match(problem.message, /never line numbers/);
  });

  test('citations in fenced code blocks are not checked', () => {
    assert.deepEqual(
      check('developer', '```\n`lib/permissions.ts nope "x"`\n```\n'),
      []
    );
  });

  test('a citation wrapped across lines of a paragraph reports its first line', () => {
    const [problem] = check(
      'developer',
      'Intro.\n\nSee `lib/permissions.ts\nhasPermission "nope"`.\n'
    );

    assert.equal(problem.line, 3);
  });

  test('a pipe escaped inside a table cell belongs to the fragment', () => {
    const repo = {
      'lib/permissions.ts':
        'export function hasPermission() {\n  return a || b;\n}\n'
    };

    assert.deepEqual(
      check(
        'analyst',
        table(
          '| ACT-01 | Rule. | `lib/permissions.ts hasPermission "a \\|\\| b"` |'
        ),
        repo
      ),
      []
    );
  });
});

describe('sentence length', () => {
  const words = (n: number) =>
    Array.from({ length: n }, (_, i) => `w${i}`).join(' ');

  test('allows 20 words and fails 21 with the line', () => {
    assert.deepEqual(check('developer', `${words(20)}.\n`), []);
    assert.deepEqual(check('developer', `# T\n\n${words(21)}.\n`), [
      {
        doc: DEVELOPER,
        kind: 'sentence',
        line: 3,
        message: '21 words, at most 20: "w0 w1 w2 w3 w4 w5 w6 w7 …"'
      }
    ]);
  });

  test('counts each sentence on its own', () => {
    assert.deepEqual(check('developer', `${words(15)}. ${words(15)}!\n`), []);
  });

  test('does not count citations or bracketed row references', () => {
    assert.deepEqual(
      check(
        'developer',
        `${words(20)} ${CITE} [ACT-01] [ACT-02, Q-03] [9a].\n`
      ),
      []
    );
  });

  test('counts any other code span as one word', () => {
    assert.deepEqual(check('developer', `${words(19)} \`a b c d\`.\n`), []);
    assert.equal(check('developer', `${words(20)} \`a b\`.\n`).length, 1);
  });

  test('a period inside a code span does not end the sentence', () => {
    assert.equal(
      check('developer', `${words(12)} \`this.x. y\` ${words(9)}.\n`).length,
      1
    );
  });

  test('ignores markup: list markers, emphasis, link targets', () => {
    assert.deepEqual(
      check(
        'developer',
        `1. **Bold** [link text](http://a.b/c/d/e) ${words(16)}.\n`
      ),
      []
    );
  });

  test('checks table cells one by one', () => {
    const [problem] = check(
      'analyst',
      table(`| ACT-01 | ${words(21)}. | ${CITE} |`)
    );

    assert.equal(problem.kind, 'sentence');
    assert.equal(problem.line, 3);
  });

  test('joins wrapped paragraph lines into one sentence', () => {
    assert.equal(check('developer', `${words(11)}\n${words(11)}.\n`).length, 1);
  });
});

describe('Source column', () => {
  test('every non-retired row needs a citation', () => {
    assert.deepEqual(
      check(
        'analyst',
        table(
          `| ACT-01 | Rule one. | ${CITE} |`,
          '| ACT-02 | Rule two. | |',
          '| ACT-03 | Retired: merged into ACT-01. | |'
        )
      ),
      [
        {
          doc: ANALYST,
          kind: 'format',
          line: 4,
          message: 'row has no citation in the Source column'
        }
      ]
    );
  });

  test('tables without a Source column need no citations', () => {
    assert.deepEqual(
      check(
        'analyst',
        '| Cell | Meaning |\n| --- | --- |\n| forced N | Hidden. |\n'
      ),
      []
    );
  });

  test('a plain code span in the Source column is not a citation', () => {
    const problems = check(
      'developer',
      table('| DEV-01 | Gotcha. | `onSubmit` |')
    );

    assert.deepEqual(
      problems.map((problem) => problem.message),
      ['row has no citation in the Source column']
    );
  });
});

describe('analyst doc', () => {
  test('has no code spans outside the Source column', () => {
    assert.deepEqual(
      check(
        'analyst',
        `Uses \`onSubmit\`.\n\n${table(`| ACT-01 | Sets \`fee\`. | ${CITE} |`)}`
      ),
      [
        {
          doc: ANALYST,
          kind: 'format',
          line: 1,
          message: 'code span `onSubmit` outside the Source column'
        },
        {
          doc: ANALYST,
          kind: 'format',
          line: 5,
          message: 'code span `fee` outside the Source column'
        }
      ]
    );
  });

  test('the developer doc may use code spans anywhere', () => {
    assert.deepEqual(check('developer', 'Uses `onSubmit`.\n'), []);
  });
});

describe('Flow section', () => {
  const flow = (...lines: string[]) =>
    ['# Feature', '', '## Flow', '', ...lines, '', '## Rules', ''].join('\n');

  test('passes when every step and branch names its rows', () => {
    assert.deepEqual(
      check(
        'analyst',
        flow(
          '1. The user opens it. [ACT-01]',
          '2. The dialog opens',
          '   with a wrapped line. [ACT-02, Q-01]',
          '',
          '**1a. The user clones.** It loads. [ACT-03] Continues at step 2.'
        )
      ),
      []
    );
  });

  test('fails a step or branch without a row reference', () => {
    assert.deepEqual(
      check(
        'analyst',
        flow(
          '1. The user opens it. [ACT-01]',
          '2. The dialog opens.',
          '',
          '**1a. The user clones.** Continues at step 2.',
          '',
          'A plain paragraph needs none.'
        )
      ).map(({ kind, line, message }) => ({ kind, line, message })),
      [
        {
          kind: 'format',
          line: 6,
          message: 'flow step names no rows, end it with [ID, ...]'
        },
        {
          kind: 'format',
          line: 8,
          message: 'flow branch names no rows, end it with [ID, ...]'
        }
      ]
    );
  });

  test('a branch reference alone does not count as a row', () => {
    assert.equal(
      check('analyst', flow('1. As in [9a]. Continues at step 2.')).length,
      1
    );
  });

  test('the developer doc is not checked', () => {
    assert.deepEqual(check('developer', flow('1. The host loads.')), []);
  });
});

describe('markdown edge cases', () => {
  const BROKEN = '`lib/permissions.ts nope "x"`';

  test('an inline triple-backtick span does not open a fence', () => {
    const problems = check(
      'developer',
      `\`\`\`js\`\`\` is how.\n\nLater ${BROKEN} here.\n`
    );

    assert.deepEqual(
      problems.map(({ kind, line }) => [kind, line]),
      [['citation', 3]]
    );
  });

  test('a fence left open is a format problem', () => {
    assert.deepEqual(check('developer', 'Text.\n\n```ts\nconst a = 1;\n'), [
      {
        doc: DEVELOPER,
        kind: 'format',
        line: 3,
        message: 'code fence is never closed'
      }
    ]);
  });

  test('a fence indented inside a list item is skipped', () => {
    assert.deepEqual(
      check('analyst', '- item\n\n    ```ts\n    const a = `x`;\n    ```\n'),
      []
    );
  });

  test('HTML comments are skipped', () => {
    assert.deepEqual(
      check(
        'analyst',
        '<!-- generated by `regen`\nstill comment -->\n\nText.\n'
      ),
      []
    );
  });

  test('an escaped backslash does not hide the code span after it', () => {
    const problems = check('developer', `a \\\\${BROKEN} b\n`);

    assert.equal(problems.length, 1);
    assert.equal(problems[0].kind, 'citation');
  });

  test('an unescaped pipe in a cited fragment names the escape', () => {
    const problems = check(
      'developer',
      'Text.\n\n| A | B |\n| --- | --- |\n| x | `lib/permissions.ts hasPermission "a || b"` |\n'
    );

    assert.deepEqual(problems, [
      {
        doc: DEVELOPER,
        kind: 'format',
        line: 5,
        message: 'unclosed code span in a table cell, escape | as \\|'
      }
    ]);
  });
});

describe('missing doc', () => {
  test('is an error', () => {
    const repo = makeRepo();
    const path = 'docs/feature/missing.md';

    assert.deepEqual(
      checkDoc(repo, new CitationResolver(repo), { owner: 'analyst', path }),
      [{ doc: path, kind: 'error', message: 'doc not found' }]
    );
  });
});
