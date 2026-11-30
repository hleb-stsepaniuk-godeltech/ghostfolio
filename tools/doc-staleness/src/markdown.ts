// Just enough Markdown for the doc checks: prose blocks, table cells and
// inline code spans, each with its line. Fenced code blocks are skipped.

export interface TableRow {
  cells: TextUnit[];
  line: number;
  retired: boolean;
  // Index of the Source column, -1 when the table has none
  sourceColumn: number;
}

export interface TextUnit {
  // Lowercase header of the column, for table cells only
  column?: string;
  heading?: boolean;
  // A list item's marker without its dot, such as 3 or -
  item?: string;
  line: number;
  row?: TableRow;
  // Lines of a wrapped paragraph are joined with \n
  text: string;
}

// [label]: target, on a line of its own. It renders as nothing.
export interface LinkDefinition {
  // Right after a table row or paragraph line, where it renders as text
  interrupts: boolean;
  // Lowercase, as labels match without regard to case
  label: string;
  line: number;
  target: string;
}

export interface CodeSpan {
  content: string;
  end: number;
  line: number;
  start: number;
}

const DELIMITER_ROW = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
// Any indent, so a fence nested in a list item counts. A backtick fence's
// info string cannot hold a backtick, else the line is an inline code span.
const FENCE = /^\s*(`{3,}(?=[^`]*$)|~{3,})/;
const HEADING = /^\s{0,3}#{1,6}\s+(.*?)(\s+#+)?\s*$/;
const LIST_ITEM = /^\s*(?:([-*+])|(\d+)[.)])\s+(.*)$/;
const RETIRED = /^[*_]*Retired:/;
const DEFINITION = /^ {0,3}\[([^[\]]+)\]:\s*(<[^<>]+>|\S+)\s*$/;

export function parseMarkdown(markdown: string) {
  const lines = markdown.split(/\r?\n/);
  const units: TextUnit[] = [];
  const rows: TableRow[] = [];
  const definitions: LinkDefinition[] = [];
  let block: { item?: string; line: number; parts: string[] } | undefined;
  let fence: { line: number; marker: string } | undefined;
  let inComment = false;

  const flush = () => {
    if (block) {
      units.push({
        ...(block.item === undefined ? {} : { item: block.item }),
        line: block.line,
        text: block.parts.join('\n')
      });
      block = undefined;
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNumber = i + 1;
    const fenceMatch = FENCE.exec(line);

    if (fence) {
      if (
        fenceMatch &&
        fenceMatch[1][0] === fence.marker[0] &&
        fenceMatch[1].length >= fence.marker.length &&
        line.trim() === fenceMatch[1]
      ) {
        fence = undefined;
      }

      continue;
    }

    if (inComment || line.trim().startsWith('<!--')) {
      flush();
      inComment = !line.includes('-->');

      continue;
    }

    if (fenceMatch) {
      flush();
      fence = { line: lineNumber, marker: fenceMatch[1] };

      continue;
    }

    if (line.trim() === '') {
      flush();

      continue;
    }

    const definition = DEFINITION.exec(line);

    if (definition) {
      const previous = lines[i - 1]?.trim() ?? '';

      flush();
      definitions.push({
        interrupts:
          previous !== '' &&
          !(DEFINITION.test(lines[i - 1]) && definitions.at(-1)?.line === i),
        label: definition[1].trim().replace(/\s+/g, ' ').toLowerCase(),
        line: lineNumber,
        target: definition[2].replace(/^<(.*)>$/, '$1')
      });

      continue;
    }

    if (line.trim().startsWith('|') && DELIMITER_ROW.test(lines[i + 1] ?? '')) {
      flush();

      const headers = splitCells(line).map((cell) =>
        cell.replace(/[*_]/g, '').trim().toLowerCase()
      );
      const sourceColumn = headers.indexOf('source');

      headers.forEach((header, k) =>
        units.push({
          column: header,
          line: lineNumber,
          text: splitCells(line)[k]
        })
      );

      i += 2;

      for (; i < lines.length && lines[i].trim().startsWith('|'); i++) {
        const texts = splitCells(lines[i]);
        const row: TableRow = {
          cells: [],
          line: i + 1,
          retired: texts.some((text) => RETIRED.test(text)),
          sourceColumn
        };

        row.cells = texts.map((text, k) => ({
          column: headers[k] ?? '',
          line: i + 1,
          row,
          text
        }));
        rows.push(row);
        units.push(...row.cells);
      }

      i--;

      continue;
    }

    const heading = HEADING.exec(line);

    if (heading) {
      flush();
      units.push({ heading: true, line: lineNumber, text: heading[1] });

      continue;
    }

    const listItem = LIST_ITEM.exec(line);

    if (listItem) {
      flush();
      block = {
        item: listItem[1] ?? listItem[2],
        line: lineNumber,
        parts: [listItem[3]]
      };

      continue;
    }

    if (block) {
      block.parts.push(line.trim());
    } else {
      block = { line: lineNumber, parts: [line.trim()] };
    }
  }

  flush();

  return { definitions, rows, unclosedFence: fence?.line, units };
}

// GFM: cells split on every unescaped pipe, code spans included, and \|
// stands for a literal pipe
function splitCells(line: string) {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/(?<!\\)\|$/, '')
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim().replace(/\\\|/g, '|'));
}

export function findCodeSpans(unit: TextUnit) {
  return scanCodeSpans(unit).spans;
}

// CommonMark code spans: a backtick run closed by a run of the same length.
// Runs without a closer are literal backticks, returned as unclosed.
export function scanCodeSpans(unit: TextUnit) {
  const { text } = unit;
  const spans: CodeSpan[] = [];
  const unclosed: number[] = [];
  let i = 0;

  while (i < text.length) {
    // A backslash escapes the next character, a backslash included
    if (text[i] === '\\') {
      i += 2;

      continue;
    }

    if (text[i] !== '`') {
      i++;

      continue;
    }

    const run = /^`+/.exec(text.slice(i))![0];
    const closing = new RegExp(`(?<!\`)${run}(?!\`)`, 'g');

    closing.lastIndex = i + run.length;

    const close = closing.exec(text);

    if (!close) {
      unclosed.push(i);
      i += run.length;

      continue;
    }

    let content = text.slice(i + run.length, close.index).replace(/\n/g, ' ');

    if (/^ [\s\S]* $/.test(content) && content.trim() !== '') {
      content = content.slice(1, -1);
    }

    spans.push({
      content,
      end: close.index + run.length,
      line: lineAt(unit, i),
      start: i
    });
    i = close.index + run.length;
  }

  return { spans, unclosed };
}

export function lineAt(unit: TextUnit, offset: number) {
  return unit.line + (unit.text.slice(0, offset).match(/\n/g)?.length ?? 0);
}
