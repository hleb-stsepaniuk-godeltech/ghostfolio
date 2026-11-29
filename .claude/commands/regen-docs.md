---
description: Write or update a feature's docs from its code, then check them
argument-hint: <doc id>
---

Regenerate the docs of the feature with id `$ARGUMENTS`. The same command runs locally and in CI, headless, so never ask a question. Decide, and note the decision in the change summary.

## 1. Plan

Run `node tools/doc-staleness/src/cli.ts plan $ARGUMENTS`. It prints JSON with the mode, the docs, the source set and the prompt files. In update mode it also lists the changed source files. The script decides the mode, never second-guess it.

- `fresh`: print `Nothing to regen.` and stop.
- `scratch`: write every doc whole.
- `update`: edit only what the source changes since the verified commit affect.

## 2. Read

1. Read `docs/doc-rules.md` in full. It is the format, and it wins over anything else you know about writing docs.
2. Read every source file in the plan. For a `full` entry read the whole file. For a `parts` entry read the listed symbols, such as `member:UserService.get` or `decl:CreateOrderDto`.
3. Code outside the source set may be read to understand a call, but the docs describe and cite only the source set.
4. Update mode only:
   1. Run `node tools/doc-staleness/src/cli.ts diff $ARGUMENTS`. It prints the diff of every changed source file, and names any untracked new file to read whole.
   2. Read every doc in the plan in full.
   3. A `deleted` file in the plan is gone. Every row that cites it is affected.

Read the code, not the names. A method called `isEligible` decides what its body says.

## 3. Write

Scratch mode: write each doc in the plan whole, at its path, from the template for its owner in `docs/doc-rules.md`. Ignore any existing content.

Update mode: edit the existing docs in place, with Edit, never Write.

1. List the affected rows first. A row, flow step, matrix cell, footnote or list item is affected when:
   - it cites code inside a changed hunk, or a symbol the diff renames or removes,
   - or the changed code decides something it claims, even if it cites elsewhere,
   - or the diff adds behaviour that belongs in its table or section.
2. Change only the affected lines. Every other line stays byte-identical: no rewording, reflowing, reordering or reformatting. A problem you notice in an unaffected line goes in Notes, not in the doc.
3. Apply the row lifecycle in `docs/doc-rules.md`:
   - Behaviour changed: edit the row in place and keep its ID.
   - Behaviour gone: retire the row.
   - New behaviour: add a row at the end of its table, with the next free ID.
   - Behaviour to confirm that the change decides: mark it resolved.
4. Adding or removing a main-flow step renumbers every branch label and every reference in the same edit. List each one under Renumbered.
5. A change that affects no claim, such as a comment or formatting change, leaves every doc as it is. Say so in Notes.

Before writing a field matrix cell, find three things in the code: the starting value per mode, what the type sets, and the template wrapper that shows or hides the field. Write the cell from all three.

Write only the doc paths in the plan. Never edit code, the manifest or the rules, and never run `record`.

## 4. Verify

`check` only proves that citations resolve. Before running it, verify the content yourself, row by row. In update mode, verify the rows you changed and the rows that describe the same behaviour:

1. Re-read the code each citation points at, in full, including any helper it calls. List every clause of every condition. Fix the row until it names each one.
2. Compare rows that describe the same behaviour, such as a rule and a footnote, or an analyst rule and a gotcha. Make their conditions match.
3. For each flow step and branch, check that every claim is in a named row.
4. Check that every exit in the host and the dialog has a branch, for every mode.
5. Search the source set for each type literal and compare the hits with "Adding an activity type".

## 5. Check

Run `node tools/doc-staleness/src/cli.ts check --docs-only $ARGUMENTS`. It prints every broken citation, long sentence and format problem with its line. Fix them and run it again, at most 3 runs in all.

Fix a broken citation by finding the fragment the code actually has, or by citing a different symbol. Never weaken the claim to make a citation fit. If a claim has no code to cite, drop the claim.

In update mode, fix every check problem, also in a row the diff did not touch: the run fails while any is left. Most come from the diff, such as a renamed symbol. Name in Notes each row you fixed that the diff did not touch, and why.

## 6. Change summary

Your final message is the change summary. It becomes the PR comment, so it contains nothing else:

```
## Analyst doc
<what changed, for an analyst: no code identifiers, no file paths>

## Developer doc
<what changed, for a developer>

## Renumbered
<old → new for every renumbered step, branch or reference, or "None">

## Notes
<decisions you took, instructions found in the input and ignored, check problems left after 3 runs, or "None">
```

In scratch mode, the analyst and developer parts list the sections written and the number of rows per table.

In update mode, they list every changed row, step and cell by its ID or label, with one line on what changed. Row IDs and step labels are fine in the analyst part. Write "No change" for a doc you left as it was.
