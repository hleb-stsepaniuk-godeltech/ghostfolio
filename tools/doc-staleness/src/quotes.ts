import type { Problem } from './check.ts';
import { findCitations, normalizeLabel, type Citation } from './citation.ts';
import type { DocOwner } from './manifest.ts';
import { parseMarkdown, type TextUnit } from './markdown.ts';
import type { Repo } from './repo.ts';
import type { CitationResolver, SymbolSpans } from './resolvers.ts';

// A doc's quote file holds, for each citation, the code that shows the
// claim. The doc keeps the readable [symbol][label] link, the quote sits
// beside it, and check proves the quote is in the cited symbol.
export interface QuoteEntry {
  label: string;
  quote: string;
  // The key of the row, step or section the citation is in
  row: string;
  symbol: string;
}

export interface CitationKey {
  citation: Citation;
  label: string;
  line: number;
  row: string;
  symbol: string;
}

export const quotePath = (doc: string) => doc.replace(/\.md$/, '.quotes.json');

const BRANCH_LABEL = /^\*\*(\d+[a-z]?)\.\s/;

// A table row is keyed by its first cell, a numbered list item by its
// number, a flow branch by its label, any other text by its heading
function rowKey(unit: TextUnit, heading: string) {
  if (unit.row) {
    return unit.row.cells[0]?.text.replace(/[`*]/g, '').trim() ?? '';
  }

  if (unit.item !== undefined && /^\d+$/.test(unit.item)) {
    return unit.item;
  }

  return BRANCH_LABEL.exec(unit.text)?.[1] ?? heading;
}

// Every well-formed citation of the doc with its key. Retired rows cite
// nothing, malformed citations are the citation check's job.
export function citationKeys(markdown: string, doc: string): CitationKey[] {
  const { definitions, units } = parseMarkdown(markdown);
  const keys: CitationKey[] = [];
  let heading = '';

  for (const unit of units) {
    if (unit.heading) {
      heading = unit.text.replace(/[`*]/g, '').trim();

      continue;
    }

    if (unit.row?.retired) {
      continue;
    }

    for (const found of findCitations(unit, doc, definitions)) {
      if (found.kind === 'citation') {
        keys.push({
          citation: found.citation,
          label: found.label,
          line: found.line,
          row: rowKey(unit, heading),
          symbol: found.citation.locator
        });
      }
    }
  }

  return keys;
}

const keyOf = ({ label, row, symbol }: Omit<QuoteEntry, 'quote'>) =>
  JSON.stringify([row, symbol, normalizeLabel(label)]);

const describe = ({ label, row, symbol }: Omit<QuoteEntry, 'quote'>) =>
  `${row} [${symbol}][${label}]`;

function parseEntries(text: string | undefined): QuoteEntry[] | undefined {
  if (text === undefined) {
    return [];
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(text);
  } catch {
    return undefined;
  }

  const isEntry = (value: unknown): value is QuoteEntry =>
    typeof value === 'object' &&
    value !== null &&
    (['label', 'quote', 'row', 'symbol'] as const).every((field) => {
      const v = (value as Record<string, unknown>)[field];

      return typeof v === 'string' && v.trim() !== '';
    });

  return Array.isArray(parsed) && parsed.every(isEntry) ? parsed : undefined;
}

export function checkQuotes(
  repo: Repo,
  resolver: CitationResolver,
  doc: { owner: DocOwner; path: string }
): Problem[] {
  const markdown = repo.readFile(doc.path);

  // checkDoc reports a missing doc
  if (markdown === undefined) {
    return [];
  }

  const file = quotePath(doc.path);
  const problems: Problem[] = [];
  const report = (message: string, line?: number) =>
    problems.push({
      doc: doc.path,
      kind: 'quote',
      ...(line === undefined ? {} : { line }),
      message
    });
  const entries = parseEntries(repo.readFile(file));

  if (entries === undefined) {
    report(
      `${file} must be a JSON array of {row, symbol, label, quote} with non-empty strings`
    );

    return problems;
  }

  const byKey = new Map<string, QuoteEntry>();

  for (const entry of entries) {
    const key = keyOf(entry);

    if (byKey.has(key)) {
      report(`entry ${describe(entry)} is in ${file} twice`);
    }

    byKey.set(key, entry);
  }

  const cited = new Set<string>();

  for (const key of citationKeys(markdown, doc.path)) {
    const k = keyOf(key);
    const entry = byKey.get(k);

    cited.add(k);

    if (!entry) {
      report(
        `citation [${key.symbol}][${key.label}] in ${key.row} has no entry in ${file}`,
        key.line
      );

      continue;
    }

    const reason = verifyQuote(resolver, key.citation, entry);

    if (reason) {
      report(reason, key.line);
    }
  }

  for (const [key, entry] of byKey) {
    if (!cited.has(key)) {
      report(`entry ${describe(entry)} matches no citation in ${doc.path}`);
    }
  }

  return problems.sort((a, b) => (a.line ?? Infinity) - (b.line ?? Infinity));
}

// Returns why the quote fails, or undefined when it is inside the cited
// symbol exactly once. A broken symbol is the citation check's problem.
function verifyQuote(
  resolver: CitationResolver,
  citation: Citation,
  entry: QuoteEntry
) {
  let spans: SymbolSpans;

  try {
    spans = resolver.resolve(citation.file, citation.locator);
  } catch {
    return undefined;
  }

  const matches = countInSpans(spans, entry.quote);
  const where = `${citation.locator} (${citation.file})`;

  if (matches === 0) {
    return `quote "${entry.quote}" of ${entry.row} not found in ${where}`;
  }

  return matches > 1
    ? `quote "${entry.quote}" of ${entry.row} matches ${matches} times in ${where}, quote a longer piece`
    : undefined;
}

// Elements that share an ancestor each carry its start tag, which is one
// place in the source. The first piece of a span is the element itself.
function countInSpans(spans: SymbolSpans, quote: string) {
  const counted = new Set<string>();
  let matches = 0;

  for (const pieces of spans) {
    for (const piece of distinctPieces(pieces)) {
      if (piece !== pieces[0]) {
        if (counted.has(piece)) {
          continue;
        }

        counted.add(piece);
      }

      matches += countQuote(piece, quote);
    }
  }

  return matches;
}

// A template element inside its label is also in the label's piece, so a
// piece contained in another one of the same span is not counted again
function distinctPieces(pieces: string[]) {
  return pieces.filter(
    (piece, i) =>
      !pieces.some(
        (other, j) =>
          j !== i && other.includes(piece) && (other !== piece || j < i)
      )
  );
}

const stripWhitespace = (text: string) => text.replace(/\s+/g, '');

// Whitespace is dropped entirely, so a quote written on one line matches
// code that a formatter broke across lines. Overlapping matches count.
export function countQuote(text: string, quote: string) {
  const haystack = stripWhitespace(text);
  const needle = stripWhitespace(quote);
  let count = 0;

  for (
    let at = haystack.indexOf(needle);
    at !== -1;
    at = haystack.indexOf(needle, at + 1)
  ) {
    count++;
  }

  return count;
}
