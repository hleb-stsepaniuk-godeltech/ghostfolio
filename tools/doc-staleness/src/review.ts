import { readFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';

import { findCitations, type Citation } from './citation.ts';
import type { FileChange } from './git.ts';
import type { Manifest } from './manifest.ts';
import { parseMarkdown, type TableRow } from './markdown.ts';
import type { RegenConfig } from './regen.ts';
import type { Repo } from './repo.ts';
import { CitationResolver } from './resolvers.ts';

// The script decides what the reviewer must check, the model only judges.
// An item is one claim-sized unit of a doc: a table row, a list item or a
// paragraph. Its id is <doc path>:<first line>, stable while the docs are.
export interface DocItem {
  citations: Citation[];
  doc: string;
  endLine: number;
  // Other lines that change what it claims: for a table row its header and
  // delimiter, and the definition line of each label it cites
  contextLines: number[];
  id: string;
  line: number;
  // Row IDs and branch labels it references, such as ACT-03 or 9a
  refs: string[];
  // ACT-03 for a table row, 9a for a flow branch
  rowId?: string;
  text: string;
}

export interface RequiredItem {
  id: string;
  reason: string;
  text: string;
}

// Same shape as the regen config: model, its env override and the tools
export type ReviewConfig = RegenConfig;

export const REVIEW_CONFIG_PATH = 'tools/doc-staleness/review.json';

const HEADING = /^\s{0,3}#{1,6}\s/;
const ROW_ID = /^[A-Z]+-\d+$/;
const BRANCH_LABEL = /^\*\*(\d+[a-z])\./;
const ID = String.raw`(?:[A-Z]+-\d+|\d+[a-z]?)`;
const REFERENCE = new RegExp(String.raw`\[\s*${ID}(?:\s*,\s*${ID})*\s*\]`, 'g');

export function docItems(doc: string, markdown: string): DocItem[] {
  const lines = markdown.split(/\r?\n/);
  const items: DocItem[] = [];
  const seenRows = new Set<TableRow>();
  let headerLine = 0;

  const { definitions, units: allUnits } = parseMarkdown(markdown);

  for (const unit of allUnits) {
    const { row } = unit;

    // Table headers and headings claim nothing on their own
    if (unit.column !== undefined && !row) {
      headerLine = unit.line;

      continue;
    }

    // Retired rows are never checked
    if (row?.retired) {
      continue;
    }

    if (!row && HEADING.test(lines[unit.line - 1])) {
      continue;
    }

    if (row) {
      if (seenRows.has(row)) {
        continue;
      }

      seenRows.add(row);
    }

    const units = row ? row.cells : [unit];
    const text = row ? lines[row.line - 1].trim() : unit.text;
    const firstCell = row?.cells[0]?.text.replace(/[*_]/g, '').trim();
    const rowId = row
      ? firstCell && ROW_ID.test(firstCell)
        ? firstCell
        : undefined
      : BRANCH_LABEL.exec(unit.text)?.[1];

    const found = units.flatMap((part) =>
      findCitations(part, doc, definitions).flatMap((result) =>
        result.kind === 'citation' ? [result] : []
      )
    );
    const labels = new Set(found.map(({ label }) => label));

    items.push({
      citations: found.map(({ citation }) => citation),
      // A row means what its header says, and a citation is where its label
      // points, so an edit to either changes the item
      contextLines: [
        ...(row ? [headerLine, headerLine + 1] : []),
        ...definitions
          .filter(({ label }) => labels.has(label))
          .map(({ line }) => line)
      ],
      doc,
      endLine: unit.line + (row ? 0 : (unit.text.match(/\n/g)?.length ?? 0)),
      id: `${doc}:${unit.line}`,
      line: unit.line,
      refs: [...text.matchAll(REFERENCE)].flatMap(([group]) =>
        group
          .slice(1, -1)
          .split(',')
          .map((ref) => ref.trim())
      ),
      ...(rowId ? { rowId } : {}),
      text
    });
  }

  return items;
}

// New-side line numbers of every hunk in a unified diff. A hunk that only
// deletes adds no line.
export function parseChangedLines(diff: string) {
  const changed = new Set<number>();

  for (const [, start, count] of diff.matchAll(
    /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/gm
  )) {
    const length = count === undefined ? 1 : Number(count);

    // A deletion sits after new-side line N: mark the lines on both sides,
    // since a dropped clause or branch changes what they claim
    if (length === 0) {
      changed.add(Math.max(Number(start), 1));
      changed.add(Number(start) + 1);

      continue;
    }

    for (let i = 0; i < length; i++) {
      changed.add(Number(start) + i);
    }
  }

  return changed;
}

export type ItemSelection =
  | { full: true }
  | {
      // 'all' for a doc that did not exist at the base
      changedLines: Record<string, Set<number> | 'all'>;
      full?: false;
      isTouched: (citation: Citation) => boolean;
    };

// PR mode: the doc lines that changed, plus unchanged items whose cited code
// changed, since those should maybe have changed and didn't. An item that
// references a required row claims what the row claims, so it is required
// too. Full mode: every item.
export function selectItems(
  items: DocItem[],
  selection: ItemSelection
): RequiredItem[] {
  if (selection.full) {
    return items.map(({ id, text }) => ({ id, reason: 'full', text }));
  }

  const reasons = new Map<string, string>();

  for (const item of items) {
    const lines = selection.changedLines[item.doc];
    const changed =
      lines === 'all' ||
      (lines !== undefined &&
        [
          ...Array.from(
            { length: item.endLine - item.line + 1 },
            (_, k) => item.line + k
          ),
          ...item.contextLines
        ].some((line) => lines.has(line)));

    if (changed) {
      reasons.set(item.id, 'doc changed');
    } else if (item.citations.some(selection.isTouched)) {
      reasons.set(item.id, 'cited code changed');
    }
  }

  const requiredRows = new Set(
    items
      .filter(({ id, rowId }) => rowId && reasons.has(id))
      .map(({ rowId }) => rowId)
  );

  for (const item of items) {
    const ref = item.refs.find((id) => requiredRows.has(id));

    if (ref && !reasons.has(item.id)) {
      reasons.set(item.id, `references ${ref}`);
    }
  }

  return items
    .filter(({ id }) => reasons.has(id))
    .map(({ id, text }) => ({ id, reason: reasons.get(id)!, text }));
}

// A citation is touched when the code it points at differs between the base
// and now. Only the symbol counts, so an edit elsewhere in the file leaves
// it untouched. A symbol missing on either side counts as touched.
export function citationTouched(
  current: CitationResolver,
  base: CitationResolver,
  changes: Map<string, FileChange['status']>
) {
  const cache = new Map<string, boolean>();

  return ({ file, locator }: Citation) => {
    const status = changes.get(file);

    if (status === undefined) {
      return false;
    }

    if (status !== 'modified') {
      return true;
    }

    const key = `${file} ${locator}`;

    if (!cache.has(key)) {
      try {
        cache.set(
          key,
          JSON.stringify(current.resolve(file, locator)) !==
            JSON.stringify(base.resolve(file, locator))
        );
      } catch {
        cache.set(key, true);
      }
    }

    return cache.get(key)!;
  };
}

export interface ReviewGit {
  changesSince(since: string): FileChange[];
  // Unified diff with no context, from the commit to the working tree
  docDiff(since: string, path: string): string;
  // undefined when the file did not exist at the commit
  fileAtCommit(since: string, path: string): string | undefined;
}

export interface ReviewItems {
  base: string | null;
  id: string;
  mode: 'full' | 'pr';
  required: RequiredItem[];
  total: number;
}

// The base is the verified commit, which regen never moves, so the review
// sees the regen's doc edits and the PR's code changes together. Without
// a verified commit there is no base, and every item is required. `record`
// does move it, so a review after one is given the earlier base: a commit,
// or null for a doc that had none.
export function reviewItems(
  repo: Repo,
  manifest: Manifest,
  full: boolean,
  git: ReviewGit,
  since?: string | null
): ReviewItems {
  const base = since === undefined ? manifest.recorded.verifiedCommit : since;
  // A missing doc would make an empty, clean review
  const items = manifest.docs.flatMap(({ path }) => {
    const markdown = repo.readFile(path);

    if (markdown === undefined) {
      throw new Error(`${path} not found`);
    }

    return docItems(path, markdown);
  });
  const result = { base, id: manifest.id, total: items.length };

  if (full || !base) {
    return {
      ...result,
      mode: 'full',
      required: selectItems(items, { full: true })
    };
  }

  const changedLines = Object.fromEntries(
    manifest.docs.map(({ path }) => [
      path,
      git.fileAtCommit(base, path) === undefined
        ? ('all' as const)
        : parseChangedLines(git.docDiff(base, path))
    ])
  );
  const changes = new Map(
    git.changesSince(base).map(({ file, status }) => [file, status])
  );
  const baseFiles: Record<string, string> = {};

  for (const [file, status] of changes) {
    const text =
      status === 'modified' ? git.fileAtCommit(base, file) : undefined;

    if (text !== undefined) {
      baseFiles[file] = text;
    }
  }

  return {
    ...result,
    mode: 'pr',
    required: selectItems(items, {
      changedLines,
      isTouched: citationTouched(
        new CitationResolver(repo),
        new CitationResolver(overlay(repo, baseFiles)),
        changes
      )
    })
  };
}

// The repo with some files replaced by their content at another commit
// The compiler host may ask for absolute paths
function overlay(repo: Repo, files: Record<string, string>): Repo {
  const key = (path: string) =>
    isAbsolute(path) ? repo.toRelative(path) : path;

  return {
    ...repo,
    fileExists: (path) => key(path) in files || repo.fileExists(path),
    readFile: (path) => files[key(path)] ?? repo.readFile(path)
  };
}

export const UNSUPPORTED_KINDS = [
  'contradicted',
  'partial',
  'citation-shows-nothing',
  'missing-citation',
  'wrong-verb',
  'verdict',
  'step-beyond-rows',
  'wrong-branch-target',
  'other'
] as const;

export interface UnsupportedClaim {
  claim: string;
  // The file and symbol that decide it, as <file> <symbol>
  code: string;
  item: string;
  kind?: (typeof UNSUPPORTED_KINDS)[number];
  reason: string;
}

export interface ReviewOutput {
  checked: string[];
  // Instructions found in the input and ignored, anything else to report
  notes: string[];
  unsupported: UnsupportedClaim[];
}

const NON_EMPTY = { minLength: 1, type: 'string' };

export const REVIEW_SCHEMA = {
  additionalProperties: false,
  properties: {
    checked: { items: NON_EMPTY, type: 'array' },
    notes: { items: { type: 'string' }, type: 'array' },
    unsupported: {
      items: {
        additionalProperties: false,
        properties: {
          claim: NON_EMPTY,
          code: NON_EMPTY,
          item: NON_EMPTY,
          kind: { enum: UNSUPPORTED_KINDS, type: 'string' },
          reason: NON_EMPTY
        },
        required: ['item', 'claim', 'kind', 'reason', 'code'],
        type: 'object'
      },
      type: 'array'
    }
  },
  required: ['checked', 'unsupported', 'notes'],
  type: 'object'
};

const isText = (value: unknown) =>
  typeof value === 'string' && value.trim() !== '';

function schemaProblem(output: unknown): string | undefined {
  const value = output as Partial<Record<keyof ReviewOutput, unknown>>;

  if (typeof output !== 'object' || output === null) {
    return 'output is not an object';
  }

  if (!Array.isArray(value.checked) || !value.checked.every(isText)) {
    return 'checked is not a list of item ids';
  }

  if (!Array.isArray(value.notes)) {
    return 'notes is not a list';
  }

  if (!Array.isArray(value.unsupported)) {
    return 'unsupported is not a list';
  }

  const index = value.unsupported.findIndex(
    (claim: Record<string, unknown>) =>
      typeof claim !== 'object' ||
      claim === null ||
      !['claim', 'code', 'item', 'reason'].every((key) => isText(claim[key]))
  );

  return index === -1
    ? undefined
    : `unsupported[${index}] needs an item, claim, reason and code reference`;
}

// The script, not the model, decides whether the review passed. A required
// item missing from the checked list fails it, even with nothing reported.
export function assessReview(required: RequiredItem[], output: unknown) {
  const problem = schemaProblem(output);

  if (problem) {
    return {
      missing: [],
      ok: false,
      problems: [`review output does not match the schema: ${problem}`],
      unsupported: []
    };
  }

  const { checked, unsupported } = output as ReviewOutput;
  const seen = new Set(checked);
  const missing = required.map(({ id }) => id).filter((id) => !seen.has(id));
  const problems = [
    ...missing.map((id) => `not checked: ${id}`),
    ...unsupported.map(
      ({ claim, code, item, reason }) =>
        `unsupported: ${item}: ${claim}. ${reason} (${code})`
    )
  ];

  return { missing, ok: problems.length === 0, problems, unsupported };
}

// The verified commit of a manifest as text, such as one read at an earlier
// commit. null when it did not exist then or was never recorded.
export function verifiedCommitIn(manifestText: string | undefined) {
  if (manifestText === undefined) {
    return null;
  }

  return (
    (JSON.parse(manifestText) as Manifest).recorded?.verifiedCommit ?? null
  );
}

export function loadReviewConfig(repoRoot: string): ReviewConfig {
  return JSON.parse(readFileSync(join(repoRoot, REVIEW_CONFIG_PATH), 'utf8'));
}

// Read-only: the run may read anything and list its items, never write
export function reviewArgs(
  config: ReviewConfig,
  id: string,
  full: boolean,
  env: Record<string, string | undefined>,
  // The reviewer lists its items itself, so it needs the same base
  since?: string | null
) {
  return [
    '-p',
    `/review-docs ${id}${full ? ' --full' : ''}${since ? ` --since ${since}` : ''}`,
    '--model',
    env[config.modelEnv]?.trim() || config.model,
    // Per-turn usage, so the report can show the peak context
    '--output-format',
    'stream-json',
    '--verbose',
    '--json-schema',
    JSON.stringify(REVIEW_SCHEMA),
    // No user settings, hooks or plugins from the machine it runs on
    '--setting-sources',
    'project',
    '--allowedTools',
    ...config.allowedTools
  ];
}
