# Doc rules

The format of every feature doc: the rules `check` enforces, the quote file beside each doc, and the row lifecycle. The sections of each doc are in `docs/doc-template.md`.

`node tools/doc-staleness/src/cli.ts check --docs-only <id>` enforces every rule here except the row lifecycle.

## Citations

A citation is a link to the symbol that decides the claim. The link text is the symbol, the label names the file:

```
| R-02 | Create sends the user back without the permission. | [ngOnInit][host] |

[host]: ../../apps/client/src/app/foo/host/host.component.ts
```

It renders as `ngOnInit`, linked to the file.

- Define each label once, at the end of the doc, one per line, after a blank line: `[host]: ../../apps/.../host.component.ts`. Without the blank line the definitions render as text. The path is relative to the doc and ends in `.ts`, `.html` or `.prisma`. `check` fails a label that is undefined, defined twice or never used.
- The link text is the bare symbol, never a code span. Put a space between a row reference and a citation: `[DEV-01] [ngOnInit][host]`.
- The symbol is never a line number, and the path has no `#L` anchor.
  - TS: a top-level declaration name, or `Class.member`. A bare member name works when exactly one class in the file has it.
  - Angular template: the value of a `formControlName`, or a method the template calls from an event binding, such as `onSubmit`. It covers the element, the start tags of its ancestor elements, the control-flow blocks around it, and the whole label of its field.
  - Prisma: an enum name.
- No other form is a citation. A code span holding a path and a symbol, or an inline link to a code file, fails `check`.
- In the analyst doc, citations and code spans appear only in the Source column of a table.

## Source column

A table with a Source column needs at least one citation in every row, except retired rows.

## Sentences

At most 20 words per sentence. Citations and bracketed row references like `[R-03]` or `[9a]` don't count. Any other code span counts as one word.

## Quote file

Each doc has a quote file beside it: `analyst.md` has `analyst.quotes.json`. It holds one entry per citation, with the code that shows the claim, copied word for word from the cited symbol.

<!-- prettier-ignore -->
```json
[
  {"row": "R-02", "symbol": "ngOnInit", "label": "host", "quote": "if (!hasPermission(user.permissions, permissions.createItem)) {"},
  {"row": "R-02", "symbol": "navigateBack", "label": "host", "quote": "this.router.navigate(['..'], { relativeTo: this.route });"}
]
```

- A JSON array, one entry per line.
- `row` is where the citation is:
  - in a table row, the text of its first cell without code or bold marks, such as `R-02`, `Quantity¹` or `home-watchlist/home-watchlist.component.ts`;
  - in the first paragraph of a numbered list item, its number, such as `4`. A nested list or a later paragraph of the item counts as anywhere else;
  - in a paragraph that starts with a branch label such as `**2a. …**`, the label, `2a`;
  - anywhere else, the text of the heading above it.
- `symbol` and `label` are the citation's link text and label.
- A citation that appears twice under one `row` shares one entry.
- `quote` is a piece of the cited symbol's code that shows the claim. Whitespace doesn't count, so a quote on one line matches code split over lines.

`check` fails when:

- a citation has no entry, or an entry has no citation;
- the quote is not in the cited symbol;
- the quote is in the cited symbol more than once. Quote a longer piece.

## Row lifecycle

- Retired row: the text cell is `Retired: <why>`, the Source cell is empty. A retired row is never checked and has no quote entry.
- Resolved behaviour to confirm: `Resolved: <one sentence>` in present tense, without "now". It cites the code that decides the current behaviour.
- IDs are never renumbered or reused. A new row takes the next free number.
- Rows never move between sections.
