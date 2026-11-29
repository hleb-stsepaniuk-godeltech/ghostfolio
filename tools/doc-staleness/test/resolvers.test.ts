import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { CitationResolver } from '../src/resolvers.ts';
import { makeRepo } from './fixture.ts';

const DIALOG_TS = 'app/feature/dialog/dialog.component.ts';
const DIALOG_HTML = 'app/feature/dialog/dialog.html';

function spans(file: string, locator: string, changes = {}) {
  return new CitationResolver(makeRepo(changes)).resolve(file, locator);
}

describe('TS resolver', () => {
  test('resolves Class.member to the member', () => {
    const [[text], ...rest] = spans(DIALOG_TS, 'GfDialogComponent.submit');

    assert.equal(rest.length, 0);
    assert.match(text, /^public submit\(dto: CreateDto, mode: Mode\)/);
    assert.doesNotMatch(text, /constructor/);
  });

  test('resolves a bare member name when one class has it', () => {
    const [[text]] = spans('app/services/user.service.ts', 'remove');

    assert.match(text, /return 'removed'/);
    assert.doesNotMatch(text, /return 'user'/);
  });

  test('resolves top-level functions, classes and variables', () => {
    assert.match(
      spans('lib/permissions.ts', 'hasPermission')[0][0],
      /^export function/
    );
    assert.match(
      spans('lib/permissions.ts', 'permissions')[0][0],
      /create: 'create'/
    );
    assert.match(
      spans('lib/dtos/create.dto.ts', 'CreateDto')[0][0],
      /helper\(\)/
    );
  });

  test('resolves an interface member', () => {
    assert.deepEqual(
      spans('lib/interfaces/activity.interface.ts', 'Activity.id'),
      [['id: string;']]
    );
  });

  test('names a missing symbol', () => {
    assert.throws(
      () => spans(DIALOG_TS, 'GfDialogComponent.onSubmit'),
      /'GfDialogComponent.onSubmit' not found in app\/feature\/dialog\/dialog.component.ts/
    );
    assert.throws(() => spans(DIALOG_TS, 'nothing'), /'nothing' not found/);
  });

  test('asks for Class.member when several classes have the member', () => {
    const file = 'lib/two.ts';
    const changes = {
      [file]:
        'class A { run() { return 1; } }\nclass B { run() { return 2; } }\n'
    };

    assert.throws(
      () => spans(file, 'run', changes),
      /in A and B, cite A.run or B.run/
    );
  });

  test('names a missing file', () => {
    assert.throws(() => spans('lib/gone.ts', 'x'), /lib\/gone.ts not found/);
  });
});

describe('template resolver', () => {
  test('resolves a formControlName to the element, ancestor attributes and blocks', () => {
    const [pieces, ...rest] = spans(DIALOG_HTML, 'quantity');

    assert.equal(rest.length, 0);
    assert.deepEqual(pieces, [
      '<input formControlName="quantity" type="number" />',
      `<div class="mb-3" [class.d-none]="type === 'VALUABLE'">`,
      "@if (mode === 'create') {",
      '<form [formGroup]="form" (ngSubmit)="submit(form.value, mode)">'
    ]);
  });

  test('includes the earlier branches of an else', () => {
    const [pieces] = spans(DIALOG_HTML, 'comment');

    assert.ok(pieces.includes("@if (mode === 'create') {"));
    assert.ok(pieces.includes('@else {'));
  });

  test('includes the switch and the case around an element', () => {
    const [pieces] = spans(DIALOG_HTML, 'fee');

    assert.ok(pieces.includes('@switch (type) {'));
    assert.ok(pieces.includes("@case ('FEE') {"));
  });

  test('resolves a method called from an event binding', () => {
    const [[element]] = spans(DIALOG_HTML, 'cancel');

    assert.equal(
      element,
      '<button type="button" (click)="cancel()">Cancel</button>'
    );
    assert.match(spans(DIALOG_HTML, 'submit')[0][0], /^<form/);
  });

  test('does not match a method that is only read, not called', () => {
    assert.throws(
      () => spans(DIALOG_HTML, 'form'),
      /no formControlName 'form' and no event binding that calls form\(\)/
    );
  });

  test('returns every element that matches', () => {
    const changes = {
      [DIALOG_HTML]: '<a (click)="go()">1</a><b (click)="x = 1; go()">2</b>'
    };

    assert.equal(spans(DIALOG_HTML, 'go', changes).length, 2);
  });

  test('resolves calls through this and safe calls', () => {
    const changes = {
      [DIALOG_HTML]: '<a (click)="this.go()">1</a><b (click)="go?.()">2</b>'
    };

    assert.equal(spans(DIALOG_HTML, 'go', changes).length, 2);
  });

  test('reports template parse errors', () => {
    assert.throws(
      () => spans(DIALOG_HTML, 'x', { [DIALOG_HTML]: '@if (a) {' }),
      /app\/feature\/dialog\/dialog.html does not parse/
    );
  });
});

describe('Prisma resolver', () => {
  test('resolves an enum block', () => {
    assert.deepEqual(spans('prisma/schema.prisma', 'Type'), [
      ['enum Type {\n  BUY\n  SELL\n}']
    ]);
  });

  test('rejects a model and a missing enum', () => {
    assert.throws(
      () => spans('prisma/schema.prisma', 'Tag'),
      /'Tag' is not an enum/
    );
    assert.throws(
      () => spans('prisma/schema.prisma', 'Nope'),
      /'Nope' is not an enum/
    );
  });
});

describe('other files', () => {
  test('have no resolver', () => {
    assert.throws(
      () => spans('app/feature/dialog/dialog.scss', 'form'),
      /no resolver for .scss files/
    );
  });
});
