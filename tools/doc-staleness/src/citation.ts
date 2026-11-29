import { posix } from 'node:path';

import {
  lineAt,
  scanCodeSpans,
  type LinkDefinition,
  type TextUnit
} from './markdown.ts';

// A citation is a reference link: [symbol][label], with the label defined
// once at the end of the doc as [label]: <path relative to the doc>. It
// renders as the symbol name, linked to the file.
export interface Citation {
  // Repo-relative
  file: string;
  locator: string;
}

export type FoundCitation = { line: number } & (
  | { citation: Citation; kind: 'citation' }
  | { kind: 'malformed'; reason: string }
);

export const CITED_EXTENSIONS = ['.html', '.prisma', '.ts'];

const LOCATOR = /^[A-Za-z_$][\w$-]*(?:\.[A-Za-z_$][\w$]*)?$/;
const NO_LINE_NUMBERS = 'symbols and links are never line numbers';
const USE_LINKS =
  'cite as [symbol][label] with the label defined at the end of the doc';
// The old format: a code span of a cited file and a second token, or a
// file with a line number
const OLD_FORMAT = /^\S+\.(?:html|prisma|ts)(?::\d+|\s+\S)/;
const REFERENCE_LINK = /\[([^[\]\n]+)\]\[([^[\]\n]*)\]/g;
const INLINE_LINK = /\[([^[\]\n]+)\]\(\s*([^()\s]+)[^()]*\)/g;

export const normalizeLabel = (label: string) =>
  label.trim().replace(/\s+/g, ' ').toLowerCase();

export const isCitedFile = (path: string) =>
  CITED_EXTENSIONS.some((extension) => path.endsWith(extension));

// The repo-relative file a link target points at, from the doc's folder
export function linkTargetFile(doc: string, target: string) {
  return posix.normalize(
    posix.join(posix.dirname(doc), target.replace(/[#?].*$/, ''))
  );
}

// Reference links of a unit outside code spans, with their offsets
export function referenceLinks(unit: TextUnit) {
  const masked = maskCodeSpans(unit);

  return [...masked.matchAll(REFERENCE_LINK)].map((match) => ({
    end: match.index + match[0].length,
    // A collapsed link, [text][], uses its text as the label
    label: normalizeLabel(match[2] || match[1]),
    start: match.index,
    text: match[1].trim()
  }));
}

export function findCitations(
  unit: TextUnit,
  doc: string,
  definitions: LinkDefinition[]
): FoundCitation[] {
  const found: (FoundCitation & { offset: number })[] = [];
  const targets = new Map<string, string>();

  // The first definition of a label wins, as in CommonMark
  for (const { label, target } of definitions) {
    if (!targets.has(label)) {
      targets.set(label, target);
    }
  }

  const add = (offset: number, result: FoundCitation | undefined) => {
    if (result) {
      found.push({ ...result, offset });
    }
  };

  for (const span of scanCodeSpans(unit).spans) {
    if (OLD_FORMAT.test(span.content.trim())) {
      add(span.start, {
        kind: 'malformed',
        line: span.line,
        reason: `\`${span.content}\`: ${USE_LINKS}`
      });
    }
  }

  const masked = maskCodeSpans(unit);

  for (const match of masked.matchAll(INLINE_LINK)) {
    const file = linkTargetFile(doc, match[2]);

    if (isCitedFile(file)) {
      add(match.index, {
        kind: 'malformed',
        line: lineAt(unit, match.index),
        reason: `inline link to ${file}, ${USE_LINKS}`
      });
    }
  }

  for (const link of referenceLinks(unit)) {
    const line = lineAt(unit, link.start);
    const target = targets.get(link.label);

    if (target === undefined) {
      add(link.start, {
        kind: 'malformed',
        line,
        reason: `link label [${link.label}] is not defined`
      });

      continue;
    }

    add(link.start, citationOf(doc, link.text, target, line));
  }

  return found
    .sort((a, b) => a.offset - b.offset)
    .map(({ offset, ...result }) => result);
}

function citationOf(
  doc: string,
  locator: string,
  target: string,
  line: number
): FoundCitation | undefined {
  const file = linkTargetFile(doc, target);

  // A link to a doc or a page is an ordinary link
  if (!isCitedFile(file)) {
    return undefined;
  }

  if (/[#?]/.test(target)) {
    return { kind: 'malformed', line, reason: `${target}: ${NO_LINE_NUMBERS}` };
  }

  if (file.startsWith('..') || posix.isAbsolute(file)) {
    return {
      kind: 'malformed',
      line,
      reason: `${target} points outside the repo`
    };
  }

  if (!LOCATOR.test(locator)) {
    return {
      kind: 'malformed',
      line,
      reason: `'${locator}' is not a symbol, ${NO_LINE_NUMBERS}`
    };
  }

  return { citation: { file, locator }, kind: 'citation', line };
}

// The unit's text with every code span blanked, offsets and newlines kept
function maskCodeSpans(unit: TextUnit) {
  let text = unit.text;

  for (const span of scanCodeSpans(unit).spans) {
    text =
      text.slice(0, span.start) +
      text.slice(span.start, span.end).replace(/[^\n]/g, ' ') +
      text.slice(span.end);
  }

  return text;
}
