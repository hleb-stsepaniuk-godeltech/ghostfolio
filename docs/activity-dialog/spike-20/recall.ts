// Spike #20: per-run recall of the full review on real errors.
// node docs/activity-dialog/spike-20/recall.ts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

interface Issue {
  borderline?: boolean;
  flags: string[];
  id: string;
  known?: number;
  label: 'not-real' | 'real';
}

const dir = import.meta.dirname;
const runs: Record<string, string> = {
  O1: 'opus-1.json',
  O2: 'opus-2.json',
  O3: 'opus-3.json',
  S1: 'sonnet-1.json',
  S2: 'sonnet-2.json',
  S3: 'sonnet-3.json'
};

const { issues } = JSON.parse(
  readFileSync(join(dir, 'labels.json'), 'utf8')
) as { issues: Issue[] };

// Every flag of every run is assigned to exactly one issue
const owner = new Map<string, string>();

for (const issue of issues) {
  for (const flag of issue.flags) {
    if (owner.has(flag)) {
      throw new Error(`${flag} is in ${owner.get(flag)} and ${issue.id}`);
    }

    owner.set(flag, issue.id);
  }
}

const flagCount: Record<string, number> = {};

for (const [run, file] of Object.entries(runs)) {
  const { unsupported } = JSON.parse(
    readFileSync(join(dir, 'runs', file), 'utf8')
  ) as { unsupported: unknown[] };

  flagCount[run] = unsupported.length;

  unsupported.forEach((_, index) => {
    const flag = `${run}.${String(index).padStart(2, '0')}`;

    if (!owner.has(flag)) {
      throw new Error(`${flag} is not labelled`);
    }

    owner.delete(flag);
  });
}

if (owner.size > 0) {
  throw new Error(`Unknown flags: ${[...owner.keys()].join(', ')}`);
}

const foundBy = (issue: Issue) => {
  return new Set(issue.flags.map((flag) => flag.split('.')[0]));
};

const real = issues.filter(({ label }) => label === 'real');
const clearReal = real.filter(({ borderline }) => !borderline);
const opusReal = real.filter((issue) => {
  return [...foundBy(issue)].some((run) => run.startsWith('O'));
});

const pct = (found: number, total: number) => {
  return `${found}/${total} (${Math.round((found / total) * 100)}%)`;
};

const recall = (run: string, pool: Issue[]) => {
  return pct(
    pool.filter((issue) => foundBy(issue).has(run)).length,
    pool.length
  );
};

const falseFlags = (run: string) => {
  return issues
    .filter(({ label }) => label === 'not-real')
    .filter((issue) => foundBy(issue).has(run)).length;
};

console.log(
  `${issues.length} issues: ${real.length} real (${clearReal.length} clear, ${real.length - clearReal.length} borderline), ${issues.length - real.length} not real.`
);
console.log(
  `${opusReal.length} real issues were found by at least one Opus run.\n`
);
console.log(
  '| Run | Flags | Recall, all real | Recall, clear real | Recall, Opus-found real | Not-real issues flagged |'
);
console.log('| --- | --- | --- | --- | --- | --- |');

for (const run of Object.keys(runs)) {
  console.log(
    `| ${run} | ${flagCount[run]} | ${recall(run, real)} | ${recall(run, clearReal)} | ${recall(run, opusReal)} | ${falseFlags(run)} |`
  );
}

const union = (prefix: string) => {
  return real.filter((issue) => {
    return [...foundBy(issue)].some((run) => run.startsWith(prefix));
  }).length;
};

console.log(`| O1+O2+O3 | | ${pct(union('O'), real.length)} | | | |`);
console.log(`| S1+S2+S3 | | ${pct(union('S'), real.length)} | | | |`);

// Section by the first line the issue sits on, in doc order
const sections: [string, number, string][] = [
  ['analyst.md', 7, 'Activity types'],
  ['analyst.md', 19, 'Flow'],
  ['analyst.md', 68, 'Field matrix'],
  ['analyst.md', 99, 'Rules'],
  ['analyst.md', 135, 'Behaviour to confirm'],
  ['developer.md', 3, 'Map'],
  ['developer.md', 24, 'Lifecycle flow'],
  ['developer.md', 44, 'Gotchas'],
  ['developer.md', 71, 'Adding a type']
];

const sectionOf = ({ item }: Issue & { item: string }) => {
  const [, doc, line] = /^(\S+):(\d+)/.exec(item) ?? [];

  return sections
    .filter(([d, start]) => d === doc && start <= Number(line))
    .at(-1)?.[2];
};

console.log('\nOpus recall on Opus-found real issues, by section:\n');
console.log('| Section | Real | O1 | O2 | O3 | Mean |');
console.log('| --- | --- | --- | --- | --- | --- |');

for (const [, , name] of sections) {
  const pool = opusReal.filter((issue) => sectionOf(issue as never) === name);

  if (pool.length === 0) {
    continue;
  }

  const hits = ['O1', 'O2', 'O3'].map((run) => {
    return pool.filter((issue) => foundBy(issue).has(run)).length;
  });
  const mean = hits.reduce((a, b) => a + b, 0) / (3 * pool.length);

  console.log(
    `| ${name} | ${pool.length} | ${hits.join(' | ')} | ${Math.round(mean * 100)}% |`
  );
}

console.log('\nReal issues by the runs that found them:\n');

for (const issue of real) {
  const by = [...foundBy(issue)].sort().join(',');
  const known = issue.known ? ` known #${issue.known}` : '';
  const mark = issue.borderline ? ' (borderline)' : '';

  console.log(`- ${issue.id}${known}${mark}: ${by}`);
}
