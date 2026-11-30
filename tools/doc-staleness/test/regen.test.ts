import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { checkManifest, recordState } from '../src/check.ts';
import {
  assessRun,
  claudeArgs,
  claudeEnv,
  parseClaudeOutput,
  regenPlan,
  runPasses,
  type Pass,
  type PassRun,
  type RegenConfig
} from '../src/regen.ts';
import { edit, makeManifest, makeRepo } from './fixture.ts';

const noChanges = () => [];

describe('regenPlan', () => {
  test('writes from scratch when never recorded', () => {
    const plan = regenPlan(makeRepo(), makeManifest(), noChanges);

    assert.equal(plan.mode, 'scratch');
    assert.equal(plan.reason, 'never recorded');
    assert.equal(plan.since, null);
  });

  test('writes from scratch when the prompt or the rules changed', () => {
    const manifest = recordState(makeRepo(), makeManifest(), 'abc123');
    const plan = regenPlan(
      makeRepo({ 'prompts/rules.md': 'new rules' }),
      manifest,
      noChanges
    );

    assert.equal(plan.mode, 'scratch');
    assert.equal(plan.reason, 'regen prompt or doc rules changed');
  });

  test('a prompt change wins over a source change', () => {
    const manifest = recordState(makeRepo(), makeManifest(), 'abc123');
    const plan = regenPlan(
      makeRepo({
        ...edit('lib/services/data.service.ts', 'return id;', 'return 1;'),
        'prompts/rules.md': 'new rules'
      }),
      manifest,
      noChanges
    );

    assert.equal(plan.mode, 'scratch');
  });

  test('updates since the verified commit when only sources changed', () => {
    const manifest = recordState(makeRepo(), makeManifest(), 'abc123');
    const plan = regenPlan(
      makeRepo(edit('lib/services/data.service.ts', 'return id;', 'return 1;')),
      manifest,
      noChanges
    );

    assert.equal(plan.mode, 'update');
    assert.equal(plan.since, 'abc123');
  });

  test('has nothing to do when fresh', () => {
    const repo = makeRepo();
    const plan = regenPlan(
      repo,
      recordState(repo, makeManifest(), 'abc123'),
      noChanges
    );

    assert.equal(plan.mode, 'fresh');
  });

  test('never asks git outside update mode', () => {
    const repo = makeRepo();
    const fail = () => {
      throw new Error('listed changes');
    };

    assert.equal(regenPlan(repo, makeManifest(), fail).changed, null);
    assert.equal(
      regenPlan(repo, recordState(repo, makeManifest(), 'abc123'), fail)
        .changed,
      null
    );
  });

  test('falls back to scratch when a doc is missing', () => {
    const manifest = recordState(makeRepo(), makeManifest(), 'abc123');
    const plan = regenPlan(
      makeRepo({
        ...edit('lib/services/data.service.ts', 'return id;', 'return 1;'),
        'docs/feature/developer.md': null
      }),
      manifest,
      noChanges
    );

    assert.equal(plan.mode, 'scratch');
    assert.equal(plan.reason, 'docs/feature/developer.md is missing');
  });

  describe('changed files', () => {
    const manifest = recordState(makeRepo(), makeManifest(), 'abc123');
    const repo = makeRepo(
      edit('lib/services/data.service.ts', 'return id;', 'return 1;')
    );

    test('lists the changes since the verified commit in the source set', () => {
      let asked: string | undefined;
      const plan = regenPlan(repo, manifest, (since) => {
        asked = since;

        return [
          { file: 'lib/services/data.service.ts', status: 'modified' },
          { file: 'app/feature/dialog/dialog.html', status: 'added' }
        ];
      });

      assert.equal(asked, 'abc123');
      assert.deepEqual(plan.changed, [
        { file: 'app/feature/dialog/dialog.html', status: 'added' },
        { file: 'lib/services/data.service.ts', status: 'modified' }
      ]);
    });

    test('drops files outside the source set', () => {
      const plan = regenPlan(repo, manifest, () => [
        { file: 'README.md', status: 'modified' },
        { file: 'lib/services/admin.service.ts', status: 'modified' },
        { file: 'app/feature/import-dialog/import.ts', status: 'modified' },
        { file: 'docs/feature/analyst.md', status: 'modified' }
      ]);

      assert.deepEqual(plan.changed, []);
    });

    test('keeps a deleted file under the root or an include', () => {
      const plan = regenPlan(repo, manifest, () => [
        { file: 'app/feature/old.component.ts', status: 'deleted' },
        { file: 'app/feature/routes.ts', status: 'deleted' },
        { file: 'app/feature/import-dialog/old.ts', status: 'deleted' },
        { file: 'lib/services/old.service.ts', status: 'deleted' }
      ]);

      assert.deepEqual(plan.changed, [
        { file: 'app/feature/old.component.ts', status: 'deleted' },
        { file: 'app/feature/routes.ts', status: 'deleted' }
      ]);
    });
  });

  test('lists the docs and the source set', () => {
    const plan = regenPlan(
      makeRepo({ 'docs/feature/developer.md': null }),
      makeManifest(),
      noChanges
    );

    assert.deepEqual(plan.docs, [
      { exists: true, owner: 'analyst', path: 'docs/feature/analyst.md' },
      { exists: false, owner: 'developer', path: 'docs/feature/developer.md' }
    ]);
    assert.deepEqual(
      plan.sources.find(
        ({ file }) => file === 'app/feature/dialog/dialog.html'
      ),
      { file: 'app/feature/dialog/dialog.html', mode: 'full' }
    );
    assert.deepEqual(
      plan.sources.find(({ file }) => file === 'lib/services/data.service.ts'),
      {
        file: 'lib/services/data.service.ts',
        mode: 'parts',
        parts: ['member:DataService.fetchActivity']
      }
    );
    assert.deepEqual(plan.prompts, ['prompts/regen.md', 'prompts/rules.md']);
  });
});

describe('check --docs-only', () => {
  test('skips staleness', () => {
    const result = checkManifest(makeRepo(), makeManifest(), {
      docsOnly: true
    });

    assert.deepEqual(result, { id: 'feature', ok: true, problems: [] });
  });

  test('still reports doc problems', () => {
    const renamed = makeRepo(
      edit(
        'app/feature/dialog/dialog.component.ts',
        'public submit(',
        'public save('
      )
    );
    const result = checkManifest(renamed, makeManifest(), { docsOnly: true });

    assert.equal(result.ok, false);
    assert.deepEqual(
      result.problems.map(({ kind }) => kind),
      ['citation']
    );
  });
});

describe('claudeArgs', () => {
  const config: RegenConfig = {
    allowedTools: ['Read', 'Grep'],
    model: 'some-model',
    modelEnv: 'DOC_REGEN_MODEL'
  };

  test('runs the slash command headless with the configured model', () => {
    const args = claudeArgs(config, makeManifest(), {});

    assert.deepEqual(args.slice(0, 2), ['-p', '/regen-docs feature']);
    assert.equal(args[args.indexOf('--model') + 1], 'some-model');
    assert.equal(args[args.indexOf('--output-format') + 1], 'json');
    assert.equal(args[args.indexOf('--setting-sources') + 1], 'project');
  });

  test('the model variable overrides the config', () => {
    const args = claudeArgs(config, makeManifest(), {
      DOC_REGEN_MODEL: ' other-model\n'
    });

    assert.equal(args[args.indexOf('--model') + 1], 'other-model');
  });

  test('may write only the docs of the manifest', () => {
    const args = claudeArgs(config, makeManifest(), {});
    const tools = args.slice(args.indexOf('--allowedTools') + 1);

    assert.deepEqual(tools, [
      'Read',
      'Grep',
      'Edit(docs/feature/analyst.md)',
      'Write(docs/feature/analyst.md)',
      'Edit(docs/feature/developer.md)',
      'Write(docs/feature/developer.md)'
    ]);
  });

  test('the verify pass runs /verify-docs and may only edit the docs', () => {
    const args = claudeArgs(config, makeManifest(), {}, 'verify');
    const tools = args.slice(args.indexOf('--allowedTools') + 1);

    assert.deepEqual(args.slice(0, 2), ['-p', '/verify-docs feature']);
    assert.equal(args[args.indexOf('--model') + 1], 'some-model');
    assert.deepEqual(tools, [
      'Read',
      'Grep',
      'Edit(docs/feature/analyst.md)',
      'Edit(docs/feature/developer.md)'
    ]);
  });
});

describe('runPasses', () => {
  const docs = ['docs/a.md', 'docs/b.md'];
  const rows = (...ids: string[]) =>
    `| ID | Rule | Source |\n| --- | --- | --- |\n${ids
      .map((id) => `| ${id} | Text. | \`x\` |`)
      .join('\n')}\n`;
  const ok = (result: string, cost: number | undefined): PassRun => ({
    kind: 'ok',
    output: { is_error: false, result, total_cost_usd: cost },
    status: 0
  });

  // Each pass sets the docs it is given, then returns its run
  function setup(
    passes: Partial<
      Record<
        Pass,
        { docs?: Record<string, string | undefined>; run: Error | PassRun }
      >
    >,
    checkOk = true,
    mode: 'scratch' | 'update' = 'scratch'
  ) {
    let state: Record<string, string | undefined> = {
      'docs/a.md': rows('ACT-01'),
      'docs/b.md': 'old b'
    };
    const calls: string[] = [];

    const report = runPasses({
      check: () => {
        calls.push('check');

        return { ok: checkOk, problems: checkOk ? [] : ['line 3: broken'] };
      },
      clearDocs: () => {
        calls.push('clear');
        state = { 'docs/a.md': undefined, 'docs/b.md': undefined };
      },
      docs,
      mode,
      readDocs: () => ({ ...state }),
      run: (pass) => {
        calls.push(pass);
        const step = passes[pass];

        assert.ok(step, `unexpected ${pass} pass`);
        state = { ...state, ...step.docs };

        if (step.run instanceof Error) {
          throw step.run;
        }

        return step.run;
      }
    });

    return { calls, report };
  }

  test('writes, verifies, then checks, and adds the costs', () => {
    const { calls, report } = setup({
      verify: {
        docs: { 'docs/a.md': rows('ACT-01', 'ACT-02', 'ACT-03') },
        run: ok('Fixed ACT-01.', 0.5)
      },
      write: {
        docs: { 'docs/a.md': rows('ACT-01', 'ACT-02'), 'docs/b.md': 'new b' },
        run: ok('## Analyst doc\nWrote it.', 1.25)
      }
    });

    assert.deepEqual(calls, ['clear', 'write', 'verify', 'check']);
    assert.equal(report.ok, true);
    assert.equal(report.costUsd, 1.75);
    assert.deepEqual(report.problems, []);
    assert.equal(
      report.summary,
      '## Analyst doc\nWrote it.\n\n## Verify\nFixed ACT-01.'
    );
  });

  test('a verify pass that changes nothing passes', () => {
    const { calls, report } = setup({
      verify: { run: ok('Nothing to fix.', 0.5) },
      write: {
        docs: { 'docs/a.md': rows('ACT-01', 'ACT-02'), 'docs/b.md': 'new b' },
        run: ok('Wrote it.', 1)
      }
    });

    assert.deepEqual(calls, ['clear', 'write', 'verify', 'check']);
    assert.equal(report.ok, true);
  });

  test('reports the check problems after the verify pass', () => {
    const { report } = setup(
      {
        verify: { run: ok('Done.', 0.5) },
        write: {
          docs: { 'docs/a.md': 'new a', 'docs/b.md': 'new b' },
          run: ok('Wrote.', 1)
        }
      },
      false
    );

    assert.equal(report.ok, false);
    assert.deepEqual(report.problems, ['line 3: broken']);
  });

  test('a failed write pass skips the verify pass and the check', () => {
    const { calls, report } = setup({
      write: { docs: { 'docs/b.md': 'new b' }, run: ok('Wrote b.', 1) }
    });

    assert.deepEqual(calls, ['clear', 'write']);
    assert.equal(report.ok, false);
    assert.equal(report.costUsd, 1);
    assert.deepEqual(report.problems, ['docs/a.md was not written']);
  });

  test('a verify pass that drops a row fails before the check', () => {
    const { calls, report } = setup({
      verify: {
        docs: { 'docs/a.md': rows('ACT-01') },
        run: ok('Merged rows.', 0.5)
      },
      write: {
        docs: { 'docs/a.md': rows('ACT-01', 'ACT-02'), 'docs/b.md': 'new b' },
        run: ok('Wrote.', 1)
      }
    });

    assert.deepEqual(calls, ['clear', 'write', 'verify']);
    assert.equal(report.ok, false);
    assert.equal(report.costUsd, 1.5);
    assert.deepEqual(report.problems, [
      'verify pass: docs/a.md lost row IDs: ACT-02'
    ]);
  });

  test('a verify pass that errors fails', () => {
    const { report } = setup({
      verify: {
        run: {
          kind: 'ok',
          output: { is_error: true, result: 'boom', total_cost_usd: 0.1 },
          status: 1
        }
      },
      write: {
        docs: { 'docs/a.md': 'new a', 'docs/b.md': 'new b' },
        run: ok('Wrote.', 1)
      }
    });

    assert.equal(report.ok, false);
    assert.deepEqual(report.problems, [
      'verify pass: claude reported an error (exit 1)'
    ]);
  });

  test('the cost is unknown when a pass that ran reported none', () => {
    const { report } = setup({
      verify: { run: ok('Done.', undefined) },
      write: {
        docs: { 'docs/a.md': 'new a', 'docs/b.md': 'new b' },
        run: ok('Wrote.', 1)
      }
    });

    assert.equal(report.costUsd, null);
  });

  test('a rejected credential stops before the verify pass', () => {
    const { calls, report } = setup({
      write: {
        run: {
          kind: 'ok',
          output: {
            api_error_status: 401,
            is_error: true,
            result: 'Invalid API key'
          },
          status: 1
        }
      }
    });

    assert.deepEqual(calls, ['clear', 'write']);
    assert.equal(report.credential, 'rejected');
    assert.deepEqual(report.problems, ['credential rejected: Invalid API key']);
  });

  test('a missing credential stops before any run', () => {
    const { calls, report } = setup({
      write: { run: { kind: 'no-credential', message: 'No credential.' } }
    });

    assert.deepEqual(calls, ['clear', 'write']);
    assert.equal(report.credential, 'missing');
    assert.deepEqual(report.problems, ['No credential.']);
  });

  test('a verify pass without a JSON result fails', () => {
    const { report } = setup({
      verify: { run: { kind: 'no-json', stdout: 'oops' } },
      write: {
        docs: { 'docs/a.md': 'new a', 'docs/b.md': 'new b' },
        run: ok('Wrote.', 1)
      }
    });

    assert.equal(report.ok, false);
    assert.deepEqual(report.problems, [
      'verify pass: claude printed no JSON result:\noops'
    ]);
  });

  test('scratch mode deletes the docs before the write pass', () => {
    const { report } = setup({
      write: {
        docs: { 'docs/a.md': rows('ACT-01') },
        run: ok('Kept the old text.', 1)
      }
    });

    assert.deepEqual(report.problems, ['docs/b.md was not written']);
  });

  test('update mode keeps the docs for the write pass', () => {
    const { calls, report } = setup(
      {
        verify: { run: ok('Done.', 0.5) },
        write: { docs: { 'docs/b.md': 'new b' }, run: ok('Edited b.', 1) }
      },
      true,
      'update'
    );

    assert.deepEqual(calls, ['write', 'verify', 'check']);
    assert.equal(report.ok, true);
  });

  test('a verify pass that crashes keeps the write summary', () => {
    const { calls, report } = setup({
      verify: { run: new Error('spawnSync claude ETIMEDOUT') },
      write: {
        docs: { 'docs/a.md': 'new a', 'docs/b.md': 'new b' },
        run: ok('Wrote.', 1)
      }
    });

    assert.deepEqual(calls, ['clear', 'write', 'verify']);
    assert.equal(report.ok, false);
    assert.equal(report.summary, 'Wrote.');
    assert.equal(report.costUsd, null);
    assert.deepEqual(report.problems, [
      'verify pass: spawnSync claude ETIMEDOUT'
    ]);
  });
});

describe('claudeEnv', () => {
  test('isolates the run from the user config of the machine', () => {
    const env = claudeEnv(
      { CLAUDE_CODE_OAUTH_TOKEN: 'token', HOME: '/home' },
      '/tmp/x'
    );

    assert.equal(env.CLAUDE_CONFIG_DIR, '/tmp/x');
    assert.equal(env.HOME, '/home');
  });

  test('trims the token', () => {
    const env = claudeEnv({ CLAUDE_CODE_OAUTH_TOKEN: ' token\n' }, '/tmp/x');

    assert.equal(env.CLAUDE_CODE_OAUTH_TOKEN, 'token');
  });

  test('accepts an API key', () => {
    const env = claudeEnv({ ANTHROPIC_API_KEY: 'key' }, '/tmp/x');

    assert.equal(env.ANTHROPIC_API_KEY, 'key');
  });

  test('fails with instructions without a credential', () => {
    assert.throws(
      () => claudeEnv({ CLAUDE_CODE_OAUTH_TOKEN: '  ' }, '/tmp/x'),
      /claude setup-token/
    );
  });
});

describe('assessRun', () => {
  const docs = ['docs/a.md', 'docs/b.md'];
  const ok = { is_error: false, mode: 'scratch' as const, status: 0 };

  test('passes when the run rewrote every doc', () => {
    assert.deepEqual(
      assessRun({
        ...ok,
        after: { 'docs/a.md': 'new a', 'docs/b.md': 'new b' },
        before: { 'docs/a.md': 'old a', 'docs/b.md': undefined },
        docs,
        permissionDenials: []
      }),
      { problems: [], warnings: [] }
    );
  });

  test('fails when a doc was left as it was', () => {
    assert.deepEqual(
      assessRun({
        ...ok,
        after: { 'docs/a.md': 'old a', 'docs/b.md': 'new b' },
        before: { 'docs/a.md': 'old a', 'docs/b.md': 'old b' },
        docs,
        permissionDenials: []
      }),
      { problems: ['docs/a.md was not rewritten'], warnings: [] }
    );
  });

  test('fails when a doc is missing after the run', () => {
    assert.deepEqual(
      assessRun({
        ...ok,
        after: { 'docs/a.md': 'new a', 'docs/b.md': undefined },
        before: { 'docs/a.md': undefined, 'docs/b.md': undefined },
        docs,
        permissionDenials: []
      }),
      { problems: ['docs/b.md was not written'], warnings: [] }
    );
  });

  test('warns about a denied tool call', () => {
    assert.deepEqual(
      assessRun({
        ...ok,
        after: { 'docs/a.md': 'new a', 'docs/b.md': 'new b' },
        before: {},
        docs,
        permissionDenials: [{ tool_name: 'Bash' }]
      }),
      { problems: [], warnings: ['1 tool call denied: Bash'] }
    );
  });

  test('names the path or command of a denied tool call', () => {
    assert.deepEqual(
      assessRun({
        ...ok,
        after: { 'docs/a.md': 'new a', 'docs/b.md': 'new b' },
        before: {},
        docs,
        permissionDenials: [
          {
            tool_input: { file_path: '/repo/docs/a.md', new_string: 'x' },
            tool_name: 'Edit'
          },
          { tool_input: { command: 'python3 fix.py' }, tool_name: 'Bash' }
        ]
      }),
      {
        problems: [],
        warnings: [
          '2 tool calls denied: Edit(/repo/docs/a.md), Bash(python3 fix.py)'
        ]
      }
    );
  });

  test('fails on an error result, even with exit status 0', () => {
    assert.deepEqual(
      assessRun({
        after: { 'docs/a.md': 'a', 'docs/b.md': 'b' },
        before: {},
        docs,
        is_error: true,
        mode: 'scratch',
        permissionDenials: [],
        status: 0
      }),
      {
        problems: ['claude reported an error (exit 0)'],
        warnings: []
      }
    );
  });

  describe('update mode', () => {
    const update = { ...ok, docs, mode: 'update' as const };
    const table = (...ids: string[]) =>
      `| ID | Rule | Source |\n| --- | --- | --- |\n${ids
        .map((id) => `| ${id} | Text. | \`x\` |`)
        .join('\n')}\n`;

    test('passes when a diff touched no row', () => {
      const same = { 'docs/a.md': 'a', 'docs/b.md': 'b' };

      assert.deepEqual(
        assessRun({
          ...update,
          after: same,
          before: same,
          permissionDenials: []
        }),
        { problems: [], warnings: [] }
      );
    });

    test('passes when rows are added or retired', () => {
      assert.deepEqual(
        assessRun({
          ...update,
          after: {
            'docs/a.md': `${table('ACT-01', 'ACT-03')}| ACT-02 | Retired: gone. | |\n`,
            'docs/b.md': 'b'
          },
          before: { 'docs/a.md': table('ACT-01', 'ACT-02'), 'docs/b.md': 'b' },
          permissionDenials: []
        }),
        { problems: [], warnings: [] }
      );
    });

    test('fails when an ID is used twice', () => {
      assert.deepEqual(
        assessRun({
          ...update,
          after: {
            'docs/a.md': `${table('ACT-01')}| ACT-01 | Retired: gone. | |\n`,
            'docs/b.md': 'b'
          },
          before: { 'docs/a.md': table('ACT-01'), 'docs/b.md': 'b' },
          permissionDenials: []
        }),
        { problems: ['docs/a.md reuses row IDs: ACT-01'], warnings: [] }
      );
    });

    test('fails when a row ID disappeared', () => {
      assert.deepEqual(
        assessRun({
          ...update,
          after: { 'docs/a.md': table('ACT-01'), 'docs/b.md': 'b' },
          before: {
            'docs/a.md': table('ACT-01', 'ACT-02', 'Q-01'),
            'docs/b.md': 'b'
          },
          permissionDenials: []
        }),
        {
          problems: ['docs/a.md lost row IDs: ACT-02, Q-01'],
          warnings: []
        }
      );
    });

    test('fails when a doc was deleted', () => {
      assert.deepEqual(
        assessRun({
          ...update,
          after: { 'docs/a.md': 'a', 'docs/b.md': undefined },
          before: { 'docs/a.md': 'a', 'docs/b.md': 'b' },
          permissionDenials: []
        }),
        { problems: ['docs/b.md was deleted'], warnings: [] }
      );
    });
  });
});

describe('parseClaudeOutput', () => {
  const turn = (input: number, cacheRead: number, cacheWrite: number) =>
    JSON.stringify({
      message: {
        usage: {
          cache_creation_input_tokens: cacheWrite,
          cache_read_input_tokens: cacheRead,
          input_tokens: input,
          output_tokens: 10
        }
      },
      type: 'assistant'
    });
  const result = JSON.stringify({
    num_turns: 2,
    result: 'done',
    total_cost_usd: 1.5,
    type: 'result'
  });

  test('reads a single JSON result', () => {
    assert.deepEqual(parseClaudeOutput(result), {
      output: JSON.parse(result),
      peakContextTokens: null
    });
  });

  test('reads the result line of a stream and the largest turn', () => {
    const stdout = [
      JSON.stringify({ subtype: 'init', type: 'system' }),
      turn(5, 1000, 200),
      turn(3, 40000, 900),
      turn(2, 30000, 0),
      result,
      ''
    ].join('\n');

    assert.deepEqual(parseClaudeOutput(stdout), {
      output: JSON.parse(result),
      peakContextTokens: 40903
    });
  });

  test('is undefined when no result was printed', () => {
    assert.equal(parseClaudeOutput('not json'), undefined);
    assert.equal(parseClaudeOutput(turn(1, 2, 3)), undefined);
  });
});
