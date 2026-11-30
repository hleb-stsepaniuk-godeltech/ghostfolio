import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { checkManifest, recordState } from '../src/check.ts';
import {
  assessRun,
  buildRegenInput,
  claudeArgs,
  claudeEnv,
  DIFF_PATH,
  parseStream,
  regenDocs,
  regenPlan,
  runTimeout,
  type ClaudeRun,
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
    instructions: 'prompts/regen.md',
    model: 'some-model',
    modelEnv: 'DOC_REGEN_MODEL'
  };
  const valueOf = (args: string[], flag: string) =>
    args[args.indexOf(flag) + 1];

  test('runs headless on a prompt from stdin, never a slash command', () => {
    const args = claudeArgs(config, makeManifest(), {});

    assert.equal(args[0], '-p');
    assert.equal(
      args.some((arg) => arg.startsWith('/')),
      false
    );
    assert.equal(valueOf(args, '--model'), 'some-model');
    assert.equal(valueOf(args, '--setting-sources'), 'project');
  });

  test('logs every turn as stream-json', () => {
    const args = claudeArgs(config, makeManifest(), {});

    assert.equal(valueOf(args, '--output-format'), 'stream-json');
    assert.ok(args.includes('--verbose'));
  });

  test('the model variable overrides the config', () => {
    const args = claudeArgs(config, makeManifest(), {
      DOC_REGEN_MODEL: ' other-model\n'
    });

    assert.equal(valueOf(args, '--model'), 'other-model');
  });

  test('has only the file tools, no shell, agents or other built-ins', () => {
    const args = claudeArgs(config, makeManifest(), {});

    assert.equal(valueOf(args, '--tools'), 'Read,Grep,Glob,Edit,Write');
    assert.equal(args.includes('--disallowedTools'), false);
  });

  test('may write only the docs and their quote files, and run no command', () => {
    const args = claudeArgs(config, makeManifest(), {});
    const allowed = args.slice(args.indexOf('--allowedTools') + 1);

    assert.deepEqual(allowed, [
      'Edit(docs/feature/analyst.md)',
      'Write(docs/feature/analyst.md)',
      'Edit(docs/feature/analyst.quotes.json)',
      'Write(docs/feature/analyst.quotes.json)',
      'Edit(docs/feature/developer.md)',
      'Write(docs/feature/developer.md)',
      'Edit(docs/feature/developer.quotes.json)',
      'Write(docs/feature/developer.quotes.json)'
    ]);
    assert.equal(
      args.some((arg) => arg.includes('cli.ts')),
      false
    );
  });

  test('resumes a session for a send-back', () => {
    const args = claudeArgs(config, makeManifest(), {}, 'session-1');

    assert.equal(valueOf(args, '--resume'), 'session-1');
    assert.equal(
      claudeArgs(config, makeManifest(), {}).includes('--resume'),
      false
    );
  });
});

describe('parseStream', () => {
  test('returns the result event', () => {
    const stdout = [
      JSON.stringify({ session_id: 's-1', subtype: 'init', type: 'system' }),
      JSON.stringify({ message: {}, type: 'assistant' }),
      'not json',
      JSON.stringify({
        is_error: false,
        result: 'Done.',
        session_id: 's-1',
        total_cost_usd: 0.5,
        type: 'result'
      }),
      ''
    ].join('\n');

    assert.deepEqual(parseStream(stdout), {
      is_error: false,
      result: 'Done.',
      session_id: 's-1',
      total_cost_usd: 0.5,
      type: 'result'
    });
  });

  test('is undefined without a result event', () => {
    assert.equal(parseStream('{"type":"system"}\n'), undefined);
  });
});

describe('buildRegenInput', () => {
  const prompts = {
    'prompts/regen.md': 'Write the docs.\n',
    'prompts/rules.md': 'Cite the code.\n'
  };
  const config = { instructions: 'prompts/regen.md' };

  function build(mode: 'scratch' | 'update', diff?: string) {
    const repo = makeRepo(prompts);
    const manifest = makeManifest();
    const plan = {
      ...regenPlan(repo, manifest, noChanges),
      changed:
        mode === 'update'
          ? [
              {
                file: 'lib/services/data.service.ts',
                status: 'modified' as const
              }
            ]
          : null,
      mode,
      since: mode === 'update' ? 'abc123' : null
    };

    return buildRegenInput(repo, manifest, plan, config, diff);
  }

  test('writes each full source file whole, at its path', () => {
    const { files } = build('scratch');

    assert.equal(
      files.get('app/feature/dialog/dialog.html'),
      makeRepo().readFile('app/feature/dialog/dialog.html')
    );
  });

  test('writes only the listed symbols of a parts entry', () => {
    const text = build('scratch').files.get('lib/services/data.service.ts')!;

    assert.match(text, /member:DataService\.fetchActivity/);
    assert.match(text, /public fetchActivity\(id: string\)/);
    assert.doesNotMatch(text, /fetchUnused/);
  });

  test('writes the rules but keeps the instructions for the prompt', () => {
    const { files } = build('scratch');

    assert.equal(files.get('prompts/rules.md'), 'Cite the code.\n');
    assert.equal(files.has('prompts/regen.md'), false);
  });

  test('scratch mode gives no docs', () => {
    const { files } = build('scratch');

    assert.equal(files.has('docs/feature/analyst.md'), false);
    assert.equal(files.has('docs/feature/analyst.quotes.json'), false);
  });

  test('update mode gives the diff, the docs and their quote files', () => {
    const { files } = build('update', 'diff --git a/x b/x\n');
    const repo = makeRepo();

    assert.equal(files.get(DIFF_PATH), 'diff --git a/x b/x\n');
    assert.equal(
      files.get('docs/feature/analyst.md'),
      repo.readFile('docs/feature/analyst.md')
    );
    assert.equal(
      files.get('docs/feature/developer.quotes.json'),
      repo.readFile('docs/feature/developer.quotes.json')
    );
  });

  test('the prompt starts with the input files and ends with the instructions', () => {
    const { files, prompt } = build('update', 'diff --git a/x b/x\n');

    assert.ok(prompt.startsWith('<documents>\n'));
    assert.ok(prompt.trimEnd().endsWith('Write the docs.\n</instructions>'));

    for (const path of files.keys()) {
      const at = prompt.indexOf(`<document path="${path}">`);

      assert.notEqual(at, -1, path);
      assert.ok(at < prompt.indexOf('<instructions>'), path);
    }
  });

  test('fails when the manifest does not hash the instructions', () => {
    const repo = makeRepo(prompts);
    const manifest = makeManifest({ prompts: ['prompts/rules.md'] });

    assert.throws(
      () =>
        buildRegenInput(
          repo,
          manifest,
          regenPlan(repo, manifest, noChanges),
          config
        ),
      /feature: prompts must list prompts\/regen\.md/
    );
  });

  test('the prompt names the mode, the docs, their quote files and the changes', () => {
    const { prompt } = build('update', '');

    assert.match(prompt, /Mode: update/);
    assert.match(
      prompt,
      /docs\/feature\/analyst\.md \(analyst\), quotes in docs\/feature\/analyst\.quotes\.json/
    );
    assert.match(prompt, /lib\/services\/data\.service\.ts \(modified\)/);
  });
});

describe('regenDocs', () => {
  const docs = ['docs/a.md', 'docs/b.md'];
  const rows = (...ids: string[]) =>
    `| ID | Rule | Source |\n| --- | --- | --- |\n${ids
      .map((id) => `| ${id} | Text. | \`x\` |`)
      .join('\n')}\n`;
  const ok = (
    result: string,
    cost: number | undefined,
    session = 'session-1'
  ): ClaudeRun => ({
    kind: 'ok',
    output: {
      is_error: false,
      result,
      session_id: session,
      total_cost_usd: cost
    },
    status: 0
  });

  interface Step {
    docs?: Record<string, string | undefined>;
    run: ClaudeRun | Error;
  }

  // Each run sets the docs of its step, then returns its result. The last
  // step repeats. Each check returns the next result, the last one repeats.
  function setup(
    steps: Step | Step[],
    checks: boolean[] = [true],
    mode: 'scratch' | 'update' = 'scratch'
  ) {
    const queue = Array.isArray(steps) ? [...steps] : [steps];
    let state: Record<string, string | undefined> = {
      'docs/a.md': rows('ACT-01'),
      'docs/b.md': 'old b'
    };
    const calls: string[] = [];
    const runs: { prompt: string; resume?: string }[] = [];
    const logged: unknown[] = [];
    let checked = 0;

    const report = regenDocs({
      check: () => {
        calls.push('check');

        const pass = checks[Math.min(checked++, checks.length - 1)];

        return {
          ok: pass,
          problems: pass ? [] : [`line 3: broken ${checked}`]
        };
      },
      clearDocs: () => {
        calls.push('clear');
        state = { 'docs/a.md': undefined, 'docs/b.md': undefined };
      },
      docs,
      log: (entry) => logged.push(entry),
      mode,
      prompt: 'THE PROMPT',
      readDocs: () => ({ ...state }),
      run: (prompt, resume) => {
        const step = queue.length > 1 ? queue.shift()! : queue[0];

        calls.push('run');
        runs.push({ prompt, ...(resume === undefined ? {} : { resume }) });
        state = { ...state, ...step.docs };

        if (step.run instanceof Error) {
          throw step.run;
        }

        return step.run;
      }
    });

    return { calls, logged, report, runs };
  }

  const written = {
    'docs/a.md': rows('ACT-01', 'ACT-02'),
    'docs/b.md': 'new b'
  };

  test('writes, then checks', () => {
    const { calls, report, runs } = setup({
      docs: written,
      run: ok('## Analyst doc\nWrote it.', 1.25)
    });

    assert.deepEqual(calls, ['clear', 'run', 'check']);
    assert.deepEqual(runs, [{ prompt: 'THE PROMPT' }]);
    assert.equal(report.ok, true);
    assert.equal(report.costUsd, 1.25);
    assert.deepEqual(report.problems, []);
    assert.equal(report.summary, '## Analyst doc\nWrote it.');
  });

  test('sends the check problems back into the same session', () => {
    const { calls, report, runs } = setup(
      [
        { docs: written, run: ok('First summary.', 1) },
        { docs: { 'docs/b.md': 'fixed b' }, run: ok('Fixed summary.', 0.25) }
      ],
      [false, true]
    );

    assert.deepEqual(calls, ['clear', 'run', 'check', 'run', 'check']);
    assert.equal(runs[1].resume, 'session-1');
    assert.match(runs[1].prompt, /line 3: broken 1/);
    assert.equal(report.ok, true);
    assert.equal(report.costUsd, 1.25);
    assert.equal(report.summary, 'Fixed summary.');
  });

  test('sends back at most 3 times, then fails with the problems left', () => {
    const { calls, report } = setup({ docs: written, run: ok('W.', 1) }, [
      false
    ]);

    assert.equal(calls.filter((call) => call === 'run').length, 4);
    assert.equal(calls.filter((call) => call === 'check').length, 4);
    assert.equal(report.ok, false);
    assert.equal(report.costUsd, 4);
    assert.deepEqual(report.problems, ['line 3: broken 4']);
  });

  test('logs each check round', () => {
    const { logged } = setup(
      [{ docs: written, run: ok('W.', 1) }, { run: ok('F.', 1) }],
      [false, true]
    );

    assert.deepEqual(logged, [
      { ok: false, problems: ['line 3: broken 1'], round: 1, type: 'check' },
      { ok: true, problems: [], round: 2, type: 'check' }
    ]);
  });

  test('a send-back that crashes makes the total cost unknown', () => {
    const { report } = setup(
      [
        { docs: written, run: ok('W.', 1.2) },
        { run: new Error('spawnSync claude ETIMEDOUT') }
      ],
      [false]
    );

    assert.equal(report.costUsd, null);
    assert.deepEqual(report.problems, ['spawnSync claude ETIMEDOUT']);
  });

  test('a send-back without a result event makes the total cost unknown', () => {
    const { report } = setup(
      [
        { docs: written, run: ok('W.', 1.2) },
        { run: { kind: 'no-json', stdout: 'killed' } }
      ],
      [false]
    );

    assert.equal(report.costUsd, null);
  });

  test('a run without a session cannot be sent back', () => {
    const { calls, report } = setup({ docs: written, run: ok('W.', 1, '') }, [
      false
    ]);

    assert.deepEqual(calls, ['clear', 'run', 'check']);
    assert.equal(report.ok, false);
    assert.deepEqual(report.problems, [
      'line 3: broken 1',
      'the run reported no session to send the problems back to'
    ]);
  });

  test('a send-back that drops a doc fails before the check', () => {
    const { calls, report } = setup(
      [
        { docs: written, run: ok('W.', 1) },
        { docs: { 'docs/b.md': undefined }, run: ok('F.', 1) }
      ],
      [false, true]
    );

    assert.deepEqual(calls, ['clear', 'run', 'check', 'run']);
    assert.deepEqual(report.problems, ['docs/b.md was not written']);
  });

  test('a failed run skips the check', () => {
    const { calls, report } = setup({
      docs: { 'docs/b.md': 'new b' },
      run: ok('Wrote b.', 1)
    });

    assert.deepEqual(calls, ['clear', 'run']);
    assert.equal(report.ok, false);
    assert.equal(report.costUsd, 1);
    assert.deepEqual(report.problems, ['docs/a.md was not written']);
  });

  test('a run that errors fails', () => {
    const { report } = setup({
      docs: written,
      run: {
        kind: 'ok',
        output: { is_error: true, result: 'boom', total_cost_usd: 0.1 },
        status: 1
      }
    });

    assert.equal(report.ok, false);
    assert.deepEqual(report.problems, ['claude reported an error (exit 1)']);
  });

  test('the cost is unknown when the run reported none', () => {
    const { report } = setup({ docs: written, run: ok('Wrote.', undefined) });

    assert.equal(report.costUsd, null);
  });

  test('a rejected credential fails before the check', () => {
    const { calls, report } = setup({
      run: {
        kind: 'ok',
        output: { api_error_status: 401, is_error: true, result: 'Bad key' },
        status: 1
      }
    });

    assert.deepEqual(calls, ['clear', 'run']);
    assert.equal(report.credential, 'rejected');
    assert.deepEqual(report.problems, ['credential rejected: Bad key']);
  });

  test('a missing credential fails', () => {
    const { calls, report } = setup({
      run: { kind: 'no-credential', message: 'No credential.' }
    });

    assert.deepEqual(calls, ['clear', 'run']);
    assert.equal(report.credential, 'missing');
    assert.deepEqual(report.problems, ['No credential.']);
  });

  test('a run without a result event fails', () => {
    const { report } = setup({ run: { kind: 'no-json', stdout: 'oops' } });

    assert.equal(report.ok, false);
    assert.deepEqual(report.problems, [
      'claude printed no result event:\noops'
    ]);
  });

  test('scratch mode deletes the docs before the run', () => {
    const { report } = setup({
      docs: { 'docs/a.md': rows('ACT-01') },
      run: ok('Kept the old text.', 1)
    });

    assert.deepEqual(report.problems, ['docs/b.md was not written']);
  });

  test('update mode keeps the docs for the run', () => {
    const { calls, report } = setup(
      { docs: { 'docs/b.md': 'new b' }, run: ok('Edited b.', 1) },
      [true],
      'update'
    );

    assert.deepEqual(calls, ['run', 'check']);
    assert.equal(report.ok, true);
  });

  test('update mode fails a run that drops a row ID', () => {
    const { report } = setup(
      { docs: { 'docs/a.md': rows() }, run: ok('Merged rows.', 1) },
      [true],
      'update'
    );

    assert.deepEqual(report.problems, ['docs/a.md lost row IDs: ACT-01']);
  });

  test('a run that crashes fails with an unknown cost', () => {
    const { calls, report } = setup({
      run: new Error('spawnSync claude ETIMEDOUT')
    });

    assert.deepEqual(calls, ['clear', 'run']);
    assert.equal(report.ok, false);
    assert.equal(report.costUsd, null);
    assert.deepEqual(report.problems, ['spawnSync claude ETIMEDOUT']);
  });
});

describe('runTimeout', () => {
  const minute = 60 * 1000;

  test('is the per-run cap while the budget has room', () => {
    assert.equal(runTimeout(100 * minute, 0, 45 * minute), 45 * minute);
  });

  test('is the time left when that is shorter', () => {
    assert.equal(
      runTimeout(50 * minute, 30 * minute, 45 * minute),
      20 * minute
    );
  });

  test('throws when too little time is left for a run', () => {
    assert.throws(
      () => runTimeout(50 * minute, 49 * minute, 45 * minute),
      /regen time budget is spent/
    );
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
