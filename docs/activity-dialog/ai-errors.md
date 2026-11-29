# AI errors in the first activity dialog docs

The analyst and developer docs in this folder were written by `/regen-docs`, run headless through `node tools/doc-staleness/src/cli.ts regen activity-dialog` with `claude-sonnet-5-5`. Nobody edited them by hand. Before runs 2 to 4, a person read the previous output line by line against the code. From run 5 on, `regen` runs a second headless pass, `/verify-docs`, and an Opus full review (`review activity-dialog --full` with `claude-opus-5-5`) finds the errors. A person labels each flag against the code. Every error found was fixed in `docs/doc-rules.md` or in the command, never in the docs.

This file is not in the manifest and is never regenerated.

## Runs

| Run | Cost  | `check`                      | Errors found by hand                      | What changed before the next run                                                                                      |
| --- | ----- | ---------------------------- | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| 1   | $1.14 | passed on the 3rd self-check | 6                                         | Legend cells redefined, host defaults named as a source, citation example added, template resolver extended to labels |
| 2   | $1.14 | passed on the 2nd self-check | 7                                         | Verify step added to the command                                                                                      |
| 3   | $1.78 | passed on the 3rd self-check | 1 wrong, 2 weak, all in the developer doc | Rule: search every place that changes a control before calling it "always"                                            |
| 4   | $1.17 | passed on the 2nd self-check | 5, all in the analyst doc                 | Verify moved to a second run that the runner starts (#21)                                                             |
| 5   | $1.80 | passed after the verify pass | 36 real, 6 of them borderline             | Scratch deletes the docs first. `check` fails a flow block with no rows. Four rules, see below                        |
| 6   | $2.60 | passed after the verify pass | 35 real, 11 of them borderline            | None. Run 6 is the shipped version.                                                                                   |

`check` passed every time. Through run 4 it only proved that each citation resolves and that each sentence is short enough, and none of the errors below were caught by it. Runs 5 and 6 cost the write pass plus the verify pass. The Opus review cost another $2.29 and $1.88.

## What went wrong

### Helpers and handlers read by their names

Run 2 described `isWriteRestricted` from its name. The helper also checks the restricted view setting, so three places in the docs dropped that exit. One rule in the same run got it right.

Run 3 called the data source "always required" from the form's initial validators. The type handler removes that validator for five cases.

Caught by reading the helper body and every `.get('dataSource')` call.

### Conditions got shorter than the code

The citation quoted the full condition, but the sentence next to it dropped a clause. Run 2 did this three times. In one case, Update Cash Balance, the sentence still said "only". The missing clauses were the manual Buy case, the type the dialog opened with, and "the activity has no account".

Caught by counting the `&&` and `||` clauses in each cited fragment.

### Cells read from one place

Run 1 marked Date as "required", although the host opens create and clone with today's date. The same run got the identical pattern right for Fee. Account missed the preset for users with one account. Update Cash Balance was "entered" for Liability and Valuable, where it is always locked and unticked.

Caught by checking each cell against the host defaults, the type handler and the `[class.d-none]` wrapper. Part of this was the rules' fault. The legend had no cell for a locked field and wrongly defined "from account" as hidden.

### Citations that resolve but prove nothing

Run 1 cited Tags with `"gf-tags-selector"` and Account with `"[hasNullOption]"`. Both resolve, so `check` passes, but neither shows the claim. A reviewer has to judge this, and so does #6.

### Missing pieces

Run 2 had no exit for update without permission, no gotcha for the three callers of `syncUpdateAccountBalanceControl`, and four places missing from "Adding an activity type". After the rules asked for one branch per exit, one row per shared method and a literal search for type names, run 3 had all of them.

## Runs 5 and 6: the verify pass (#21)

The flag labels are in `verify-21/run-5-labels.json` and `verify-21/run-6-labels.json`, next to each review's JSON and each regen's log.

### What the verify pass did

In run 5 the verify pass changed 19 rows and steps and added 7. Most fixes completed a condition, such as Liability and Valuable missing from the Update Cash Balance rule. It also added the row for Save disabled until the form is dirty and valid, which run 4 left out. All five known errors from run 4 are fixed in run 6.

### Scratch mode kept the old text

The run 5 write pass read the shipped docs and kept their text. Its summary said "I did not rewrite from blank". `assessRun` only checked that each doc changed, so the run passed. Known errors 3 and 5 came through that way. The runner now deletes the docs before a scratch write pass.

### Rules that `check` now enforces

- A fragment must match once in its symbol. Run 5 found 21 shipped citations that matched more than once and lengthened them.
- Each flow step and branch names at least one row. Known error 5 broke this rule in runs 4 and 5.

### A side effect of the match-once rule

In run 6 the Name requirement is set in two branches, so the shortest fragment matched twice. The model lengthened it onto the next line and dropped the line that shows the claim. Four type rows and ACT-20 cite a revalidation of Name and nothing that makes it required.

### Changes after run 5

- Each type, mode and value a row names needs its own citation.
- A comment is not code.
- A flow step that says "as for Buy" names the rows of every field it means.
- Each job in a Map role gets its own citation.
- `/verify-docs` splits each row into its claims and lists every path that fires a subscription, at open in each mode.

### Why the loop stopped after run 6

Run 5 had 36 real issues and run 6 had 35. Each scratch rewrite fixed the rows the last review flagged and wrote about as many new problems. A single Opus review also misses 26 to 41% of the real errors (#20), so a clean review would prove little. A third loop was started and stopped before it wrote anything.

No run tested the three changes drafted for that loop, so they were reverted:

1. A longer fragment keeps the line that shows the claim.
2. A step that says a field is hidden names a row that says so.
3. The rows the cover pass adds go through the verify steps too.

## Known errors in the shipped docs

The shipped docs are run 6. Its review found 35 real issues, all open. `verify-21/run-6-labels.json` lists each one by flag. By kind:

- 9 citations that show one part of a claim, such as one branch of four types or one clause of a condition.
- 9 claims about behaviour that leave out a case. Footnote 4 says a clone starts Unit Price with the source value, where the host sets it to null.
- 5 flow steps that claim more than their rows, mostly "hidden" backed by a row that only states the value.
- 4 Map roles that cite one line for several jobs.
- 3 matrix cells that depend on the mode and carry no footnote.
- 2 type rows whose longer fragment no longer shows the claim.
- 2 claims that rest on a code comment.
- 1 missed subscription path. A symbol pick that makes a Buy Manual leaves Update Cash Balance enabled.

They stay unfixed because the docs get no hand edits.

## What this means for the pipeline

- A green `check` says nothing about whether a claim is true. The independent review in #6 is required.
- The same command and rules gave different quality from one run to the next. Run 3 verified and run 4 didn't. The runner can't enforce a step the model is free to skip. The runner now starts the verify pass, at $0.96 and $1.22 in runs 5 and 6.
- More rule text fixes the kind of error it names and little else. A rule that `check` enforces holds in every run.
- A scratch rewrite throws away what a review found. A pass that fixes the flagged rows in place would carry the review into the next doc.
- Errors caused by the rules look the same in the output as model errors. Two of run 1's six came from the legend.
