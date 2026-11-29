import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import type { CheckResult } from '../src/check.ts';
import {
  credentialProblem,
  renderComment,
  triage,
  type RegenReport
} from '../src/ci.ts';

const result = (id: string, kinds: string[]): CheckResult => ({
  id,
  ok: kinds.length === 0,
  problems: kinds.map((kind) => ({
    kind: kind as CheckResult['problems'][number]['kind'],
    message: `${kind} problem`
  }))
});

const report = (overrides: Partial<RegenReport> = {}): RegenReport => ({
  costUsd: 0.42,
  credential: null,
  id: 'activity-dialog',
  mode: 'update',
  ok: true,
  problems: [],
  summary: '## Analyst doc\nACT-03: new rule\n\n## Developer doc\nNo change',
  ...overrides
});

describe('triage', () => {
  test('a fresh doc needs nothing', () => {
    assert.deepEqual(triage([result('a', [])]), { broken: [], stale: [] });
  });

  test('a stale doc goes to regen, even with other problems', () => {
    assert.deepEqual(triage([result('a', ['stale', 'citation'])]), {
      broken: [],
      stale: ['a']
    });
  });

  test('a broken doc whose sources did not change goes to a human', () => {
    const broken = result('b', ['citation']);

    assert.deepEqual(triage([broken]), { broken: [broken], stale: [] });
  });

  // Nothing is committed while a doc is broken, so a regen would be paid for
  // again on every push
  test('a broken doc holds back the regen of every stale doc', () => {
    const broken = result('b', ['citation']);

    assert.deepEqual(triage([result('a', ['stale']), broken]), {
      broken: [broken],
      stale: []
    });
  });
});

describe('credentialProblem', () => {
  test('a 401 is a rejected credential', () => {
    assert.equal(
      credentialProblem({
        api_error_status: 401,
        api_error_type: 'authentication_error',
        is_error: true
      }),
      'rejected'
    );
  });

  test('a 403 permission error is a rejected credential', () => {
    assert.equal(
      credentialProblem({ api_error_status: 403, is_error: true }),
      'rejected'
    );
  });

  test('any other error is not a credential problem', () => {
    assert.equal(
      credentialProblem({ api_error_status: 529, is_error: true }),
      null
    );
    assert.equal(credentialProblem({ is_error: false }), null);
  });
});

describe('renderComment', () => {
  test('says nothing when there was nothing to do', () => {
    assert.equal(renderComment({ broken: [], reports: [] }), null);
  });

  test('posts the change summary and the cost', () => {
    const comment = renderComment({ broken: [], reports: [report()] })!;

    assert.match(comment, /activity-dialog/);
    assert.match(comment, /update/);
    assert.match(comment, /ACT-03: new rule/);
    assert.match(comment, /\$0\.42/);
  });

  test('adds up the cost of several docs', () => {
    const comment = renderComment({
      broken: [],
      reports: [report(), report({ costUsd: 1.08, id: 'other' })]
    })!;

    assert.match(comment, /\$1\.50/);
  });

  test('an unknown cost is said to be unknown', () => {
    const comment = renderComment({
      broken: [],
      reports: [report({ costUsd: null })]
    })!;

    assert.match(comment, /unknown/);
  });

  test('a failed check posts the findings and says nothing was committed', () => {
    const comment = renderComment({
      broken: [],
      reports: [
        report({
          ok: false,
          problems: ['citation: docs/a.md:12: fragment not found']
        })
      ]
    })!;

    assert.match(comment, /nothing was committed/i);
    assert.match(comment, /docs\/a\.md:12: fragment not found/);
  });

  test('a run that crashed before its mode was known says so', () => {
    const comment = renderComment({
      broken: [],
      reports: [
        report({
          costUsd: null,
          mode: null,
          ok: false,
          problems: ['error: spawnSync claude ETIMEDOUT']
        })
      ]
    })!;

    assert.match(comment, /`activity-dialog`, run crashed/);
    assert.doesNotMatch(comment, /null/);
    assert.match(comment, /ETIMEDOUT/);
  });

  test('a broken doc with unchanged sources is reported for a human', () => {
    const comment = renderComment({
      broken: [
        {
          id: 'b',
          ok: false,
          problems: [
            { doc: 'docs/b.md', kind: 'citation', line: 4, message: 'gone' }
          ]
        }
      ],
      reports: []
    })!;

    assert.match(comment, /nothing was committed/i);
    assert.match(comment, /docs\/b\.md:4: gone/);
  });

  test('a missing credential tells how to regen locally', () => {
    const comment = renderComment({
      broken: [],
      reports: [
        report({ costUsd: null, credential: 'missing', ok: false, summary: '' })
      ]
    })!;

    assert.match(comment, /fork/i);
    assert.match(comment, /cli\.ts regen activity-dialog/);
    assert.match(comment, /cli\.ts record activity-dialog/);
  });

  test('a rejected credential is called a setup problem', () => {
    const comment = renderComment({
      broken: [],
      reports: [
        report({ costUsd: 0, credential: 'rejected', ok: false, summary: '' })
      ]
    })!;

    assert.match(comment, /setup problem/i);
    assert.match(comment, /CLAUDE_CODE_OAUTH_TOKEN/);
    assert.match(comment, /claude setup-token/);
  });

  test('links the run when given', () => {
    const comment = renderComment(
      { broken: [], reports: [report()] },
      'https://github.com/o/r/actions/runs/1'
    )!;

    assert.match(comment, /actions\/runs\/1/);
  });
});
