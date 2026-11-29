// A citation is one inline code span: <file> <symbol> "<fragment>". The
// fragment runs to the last quote of the span, so it can contain quotes.
export interface Citation {
  file: string;
  fragment: string;
  locator: string;
}

export type ParsedCitation =
  | { kind: 'citation'; citation: Citation }
  | { kind: 'malformed'; reason: string }
  | { kind: 'none' };

export const CITED_EXTENSIONS = ['.html', '.prisma', '.ts'];

const CITED_FILE = /^\S+\.(?:html|prisma|ts)\b/;
const FORMAT = /^(\S+)\s+(\S+)\s+"([\s\S]*)"$/;
const LOCATOR = /^[A-Za-z_$][\w$-]*(?:\.[A-Za-z_$][\w$]*)?$/;
const NO_LINE_NUMBERS = 'locators are symbols, never line numbers';

// Any span starting with a cited file and a second token is meant as a
// citation, so a typo in it fails instead of turning into a plain code span
export function parseCitation(span: string): ParsedCitation {
  const content = span.trim();

  if (!CITED_FILE.test(content)) {
    return { kind: 'none' };
  }

  const [file] = content.split(/\s/, 1);
  const fileOk = CITED_EXTENSIONS.some((extension) => file.endsWith(extension));

  if (!fileOk && /:\d+$/.test(file)) {
    return { kind: 'malformed', reason: NO_LINE_NUMBERS };
  }

  if (file === content) {
    return { kind: 'none' };
  }

  const match = FORMAT.exec(content);

  if (!fileOk || !match) {
    return {
      kind: 'malformed',
      reason: `expected <file> <symbol> "<fragment>" in \`${content}\``
    };
  }

  const [, , locator, fragment] = match;

  if (!LOCATOR.test(locator)) {
    return {
      kind: 'malformed',
      reason: `'${locator}' is not a symbol, ${NO_LINE_NUMBERS}`
    };
  }

  if (fragment.trim() === '') {
    return { kind: 'malformed', reason: `empty fragment in \`${content}\`` };
  }

  return { kind: 'citation', citation: { file, fragment, locator } };
}

function stripWhitespace(text: string) {
  return text.replace(/\s+/g, '');
}

// Whitespace is dropped entirely, so a fragment written on one line matches
// code that a formatter broke across lines
export function containsFragment(text: string, fragment: string) {
  return stripWhitespace(text).includes(stripWhitespace(fragment));
}

// Overlapping matches count, so "aa" is twice in "aaa"
export function countFragment(text: string, fragment: string) {
  const haystack = stripWhitespace(text);
  const needle = stripWhitespace(fragment);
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
