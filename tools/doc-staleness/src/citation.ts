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
  | { citation: Citation; kind: 'citation'; label: string }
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
const ROW_REFERENCE = /^[A-Z]+-\d+$|^\d+[a-z]?$/;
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

  return [...masked.matchAll(REFERENCE_LINK)].map((match) => {
    const textStart = match.index + 1;
    const rawText = unit.text.slice(textStart, textStart + match[1].length);

    return {
      end: match.index + match[0].length,
      // A collapsed link, [text][], uses its text as the label
      label: normalizeLabel(match[2] || rawText),
      rawText: rawText.trim(),
      start: match.index,
      text: match[1].trim()
    };
  });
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
        reason: ROW_REFERENCE.test(link.rawText)
          ? `put a space between [${link.rawText}] and the citation after it`
          : `link label [${link.label}] is not defined`
      });

      continue;
    }

    if (link.rawText.includes('`')) {
      add(
        link.start,
        isCitedFile(linkTargetFile(doc, unquote(target)))
          ? {
              kind: 'malformed',
              line,
              reason: `link text ${link.rawText} is a code span, write the bare symbol`
            }
          : undefined
      );

      continue;
    }

    add(link.start, citationOf(doc, link.text, target, line, link.label));
  }

  return found
    .sort((a, b) => a.offset - b.offset)
    .map(({ offset, ...result }) => result);
}

const unquote = (target: string) => target.replace(/^<(.*)>$/, '$1');

function citationOf(
  doc: string,
  locator: string,
  target: string,
  line: number,
  label: string
): FoundCitation | undefined {
  // Joining would turn these into paths under the doc's folder
  if (/^\/|^[a-z][a-z\d+.-]*:/i.test(target)) {
    return isCitedFile(target.replace(/[#?].*$/, ''))
      ? {
          kind: 'malformed',
          line,
          reason: `${target}: link a path relative to the doc`
        }
      : undefined;
  }

  const file = linkTargetFile(doc, target);

  // A link to a doc or a page is an ordinary link
  if (!isCitedFile(file)) {
    return undefined;
  }

  if (/[#?]/.test(target)) {
    return { kind: 'malformed', line, reason: `${target}: ${NO_LINE_NUMBERS}` };
  }

  if (file.startsWith('..')) {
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

  return { citation: { file, locator }, kind: 'citation', label, line };
}

// The unit's text with every code span and escaped character blanked,
// offsets and newlines kept
function maskCodeSpans(unit: TextUnit) {
  let text = unit.text.replace(/\\[\s\S]/g, (escape) =>
    escape.includes('\n') ? ' \n' : '  '
  );

  for (const span of scanCodeSpans(unit).spans) {
    text =
      text.slice(0, span.start) +
      text.slice(span.start, span.end).replace(/[^\n]/g, ' ') +
      text.slice(span.end);
  }

  return text;
}
