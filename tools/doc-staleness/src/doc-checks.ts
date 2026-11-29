import type { Problem } from './check.ts';
import { countFragment, parseCitation, type Citation } from './citation.ts';
import type { DocOwner } from './manifest.ts';
import {
  findCodeSpans,
  lineAt,
  parseMarkdown,
  scanCodeSpans,
  type TableRow,
  type TextUnit
} from './markdown.ts';
import type { Repo } from './repo.ts';
import type { CitationResolver } from './resolvers.ts';

export const MAX_SENTENCE_WORDS = 20;

const ID = String.raw`(?:[A-Z]+-\d+|\d+[a-z]?)`;
const ROW_REFERENCE = new RegExp(
  String.raw`\[\s*${ID}(?:\s*,\s*${ID})*\s*\]`,
  'g'
);
const LINK = /\[([^\]]*)\]\([^)]*\)/g;
const SENTENCE_END = /[.!?]+(?=\s|$)/g;
const WORD = /[\p{L}\p{N}]/u;

export function checkDoc(
  repo: Repo,
  resolver: CitationResolver,
  doc: { owner: DocOwner; path: string }
): Problem[] {
  const markdown = repo.readFile(doc.path);

  if (markdown === undefined) {
    return [{ doc: doc.path, kind: 'error', message: 'doc not found' }];
  }

  const problems: Problem[] = [];
  const report = (kind: Problem['kind'], line: number, message: string) =>
    problems.push({ doc: doc.path, kind, line, message });
  const { rows, unclosedFence, units } = parseMarkdown(markdown);

  if (unclosedFence !== undefined) {
    report('format', unclosedFence, 'code fence is never closed');
  }
  const citedRows = new Set<TableRow>();
  const unclosedRows = new Set<TableRow>();

  for (const unit of units) {
    const inSource = unit.row !== undefined && unit.column === 'source';

    const { spans, unclosed } = scanCodeSpans(unit);

    // GFM splits cells on every unescaped pipe, code spans included
    if (unit.row && unclosed.length > 0 && !unclosedRows.has(unit.row)) {
      unclosedRows.add(unit.row);
      report(
        'format',
        unit.line,
        'unclosed code span in a table cell, escape | as \\|'
      );
    }

    for (const span of spans) {
      if (doc.owner === 'analyst' && !inSource) {
        report(
          'format',
          span.line,
          `code span \`${span.content}\` outside the Source column`
        );
      }

      // Retired rows have an empty source cell and are never checked
      if (unit.row?.retired) {
        continue;
      }

      const parsed = parseCitation(span.content);

      if (parsed.kind === 'malformed') {
        report('citation', span.line, parsed.reason);
      } else if (parsed.kind === 'citation') {
        const reason = verifyCitation(resolver, parsed.citation);

        if (reason) {
          report('citation', span.line, reason);
        }

        // A broken citation is still a citation, reported on its own
        if (inSource && unit.row) {
          citedRows.add(unit.row);
        }
      }
    }

    for (const sentence of longSentences(unit)) {
      report('sentence', sentence.line, sentence.message);
    }
  }

  for (const row of rows) {
    if (row.sourceColumn !== -1 && !row.retired && !citedRows.has(row)) {
      report('format', row.line, 'row has no citation in the Source column');
    }
  }

  if (doc.owner === 'analyst') {
    for (const { kind, line } of unbackedFlowBlocks(markdown)) {
      report(
        'format',
        line,
        `flow ${kind} names no rows, end it with [ID, ...]`
      );
    }
  }

  return problems.sort((a, b) => a.line! - b.line!);
}

const FLOW_STEP = /^\d+\.\s/;
const FLOW_BRANCH = /^\*\*\d+[a-z]\.\s/;
const ROW_ID_REFERENCE = /\[[^\]]*\b[A-Z]+-\d+\b[^\]]*\]/;

// Each main-flow step and branch of the analyst Flow section names the rows
// that back it. A branch reference such as [9a] is not a row.
function unbackedFlowBlocks(markdown: string) {
  const lines = markdown.split('\n');
  const start = lines.findIndex((line) => /^##\s+Flow\s*$/.test(line));

  if (start === -1) {
    return [];
  }

  const blocks: { kind: 'branch' | 'step'; line: number; text: string }[] = [];

  for (let i = start + 1; i < lines.length && !/^##?\s/.test(lines[i]); i++) {
    const line = lines[i];
    const kind = FLOW_STEP.test(line)
      ? 'step'
      : FLOW_BRANCH.test(line)
        ? 'branch'
        : undefined;
    const last = blocks.at(-1);

    if (kind) {
      blocks.push({ kind, line: i + 1, text: line });
    } else if (last && line.trim() !== '' && lines[i - 1].trim() !== '') {
      last.text += `\n${line}`;
    }
  }

  return blocks.filter(({ text }) => !ROW_ID_REFERENCE.test(text));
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

// Returns why the citation is broken, or undefined when the fragment is
// inside the resolved span exactly once. A fragment that matches twice
// leaves open which line the claim rests on, and the fix is a longer
// fragment. Whether it supports the claim is the reviewer's call, not this
// script's.
function verifyCitation(resolver: CitationResolver, citation: Citation) {
  let spans: string[][];

  try {
    spans = resolver.resolve(citation.file, citation.locator);
  } catch (error) {
    return (error as Error).message;
  }

  // Elements that share an ancestor each carry its start tag, which is one
  // place in the source. The first piece of a span is the element itself.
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

      matches += countFragment(piece, citation.fragment);
    }
  }
  const where = `${citation.locator} (${citation.file})`;

  if (matches === 0) {
    return `fragment "${citation.fragment}" not found in ${where}`;
  }

  return matches > 1
    ? `fragment "${citation.fragment}" matches ${matches} times in ${where}, quote a longer fragment`
    : undefined;
}

// Citations and bracketed row references don't count, any other code span is
// one word. Newlines are kept so each sentence reports its own line.
function longSentences(unit: TextUnit) {
  let text = unit.text;

  for (const span of findCodeSpans(unit).reverse()) {
    const newlines = '\n'.repeat(
      (text.slice(span.start, span.end).match(/\n/g) ?? []).length
    );
    const replacement =
      parseCitation(span.content).kind === 'none' ? ' code ' : ' ';

    text =
      text.slice(0, span.start) + replacement + newlines + text.slice(span.end);
  }

  text = text
    .replace(LINK, '$1')
    .replace(ROW_REFERENCE, ' ')
    .replace(/\*/g, '');

  const long: { line: number; message: string }[] = [];
  const ends = [...text.matchAll(SENTENCE_END)].map((match) => ({
    end: match.index,
    next: match.index + match[0].length
  }));
  let start = 0;

  for (const { end, next } of [
    ...ends,
    { end: text.length, next: text.length }
  ]) {
    const sentence = text.slice(start, end);
    const words = sentence.split(/\s+/).filter((token) => WORD.test(token));
    const leading = sentence.length - sentence.trimStart().length;

    if (words.length > MAX_SENTENCE_WORDS) {
      long.push({
        line: lineAt({ ...unit, text }, start + leading),
        message: `${words.length} words, at most ${MAX_SENTENCE_WORDS}: "${words
          .slice(0, 8)
          .join(' ')} …"`
      });
    }

    start = next;
  }

  return long;
}
