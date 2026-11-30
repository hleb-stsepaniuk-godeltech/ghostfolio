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
| 6   | $2.60 | passed after the verify pass | 35 real, 11 of them borderline            | Citations become `[symbol][label]` links, fragments dropped (#25)                                                     |
| 7   | $1.52 | passed after the verify pass | 46 real, 8 of them borderline             | None yet. Run 7 is the shipped version.                                                                               |

`check` passed every time. Through run 4 it only proved that each citation resolves and that each sentence is short enough, and none of the errors below were caught by it. Runs 5 to 7 cost the write pass plus the verify pass. The Opus review cost another $2.29, $1.88 and $1.84. Run 7 ran in CI on #25.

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

## Run 7: link citations (#25)

Citations changed from a path, a symbol and a quoted fragment to a link, `[ngOnInit][host]`, with the path defined once at the end of the doc. The rows read better. The quoted fragment used to force the writer to find the line that shows the claim. Without it, the writer often links the wrong symbol. The flag labels are in `run-7/labels.json`, next to the review's JSON and log.

### The obvious symbol instead of the deciding one

12 of the 46 issues link a symbol that resolves but does not decide the claim. The pattern is the callee instead of the caller:

- Six analyst rows cite `[onSubmit][dialog-html]` for what the save sends. That resolves to the template's form element. The component's `onSubmit` builds the request.
- Three developer steps cite a `DataService` method that only sends the HTTP call. The host's `ngOnInit` or `openDialog`, or the dialog's `ngOnInit`, decides when it is called and what happens after. A fourth cites the helpers `isWriteRestricted` and `hasPermission` instead of the check in the host's `ngOnInit` that calls them.
- Fee, Interest and Liability say "It has no asset" and cite the type option, which holds only the description.

Another 10 link one symbol where two decide the claim. Five matrix rows cite only the template control, which shows whether the field is hidden but not the value the type subscription sets.

Run 6 had 15 citation issues, 2 of them fragment drift. Run 7 has 22. I think the quoted fragment held some of these off, because a quote from the callee showed at a glance that it proved nothing. It didn't stop all of them: run 6 cited `DataService.postActivity` with its URL for a Map role.

### The rest

24 issues are not about citations, against 20 in run 6. Run 7 is also longer, 296 lines against 250.

- 6 flow steps claim more than their rows. "The fields match Buy" names three of the rows it means.
- 6 behaviour claims leave out a case or contradict the code. Branch 9a says the fields show a message. The template has no `mat-error`, so they show none, and Q-04 says so.
- 5 subscription paths are missed. The type subscription runs on open in clone and update mode. It sets Unit Price to 0 for a cloned Fee, and Fee to 0 for an updated Interest, Liability or manually sourced Buy.
- 4 claims rest on code outside the source set without saying so, such as the HTTP interceptor's error snackbar.
- 1 matrix footnote, 1 claim that rests on a comment, and 3 behaviour-to-confirm rows that ask nothing.

Three flags are not real. Two repeat spike-20's K12, one repeats K01.

## Known errors in the shipped docs

The shipped docs are run 7. Its review found 46 real issues, all open. `run-7/labels.json` lists each one by flag. They stay unfixed because the docs get no hand edits.

## What this means for the pipeline

- A green `check` says nothing about whether a claim is true. The independent review in #6 is required.
- The same command and rules gave different quality from one run to the next. Run 3 verified and run 4 didn't. The runner can't enforce a step the model is free to skip. The runner now starts the verify pass, at $0.96 and $1.22 in runs 5 and 6.
- More rule text fixes the kind of error it names and little else. A rule that `check` enforces holds in every run.
- A scratch rewrite throws away what a review found. A pass that fixes the flagged rows in place would carry the review into the next doc.
- Errors caused by the rules look the same in the output as model errors. Two of run 1's six came from the legend.
- Readable citations cost accuracy. Without the fragment, `check` can only prove that the symbol exists, and the writer often links the callee. `check` cannot tell the caller from the callee, so I think the fix is a prompt rule for it, or the review flags fed into a pass that fixes the rows in place.
