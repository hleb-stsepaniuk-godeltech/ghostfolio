import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { parseChanges } from '../src/git.ts';

describe('parseChanges', () => {
  test('maps name-status lines and adds untracked files', () => {
    assert.deepEqual(
      parseChanges('M\0a.ts\0A\0b.ts\0D\0c.ts\0T\0d.ts\0', 'e.ts\0f.ts\0'),
      [
        { file: 'a.ts', status: 'modified' },
        { file: 'b.ts', status: 'added' },
        { file: 'c.ts', status: 'deleted' },
        { file: 'd.ts', status: 'modified' },
        { file: 'e.ts', status: 'added' },
        { file: 'f.ts', status: 'added' }
      ]
    );
  });

  test('keeps paths with special characters unquoted', () => {
    assert.deepEqual(parseChanges('M\0dir/é "x".ts\0', 'a\tb.ts\0'), [
      { file: 'dir/é "x".ts', status: 'modified' },
      { file: 'a\tb.ts', status: 'added' }
    ]);
  });

  test('is empty when nothing changed', () => {
    assert.deepEqual(parseChanges('', ''), []);
  });
});
