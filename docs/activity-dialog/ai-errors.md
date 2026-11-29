# AI errors in the first activity dialog docs

The analyst and developer docs in this folder were written by `/regen-docs`, run headless through `node tools/doc-staleness/src/cli.ts regen activity-dialog` with `claude-sonnet-5-5`. Nobody edited them by hand. Before each run, a person read the previous output line by line against the code. Every error found was fixed in `docs/doc-rules.md` or in the command, never in the docs.

This file is not in the manifest and is never regenerated.

## Runs

| Run | Cost  | `check`                      | Errors found by hand                      | What changed before the next run                                                                                      |
| --- | ----- | ---------------------------- | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| 1   | $1.14 | passed on the 3rd self-check | 6                                         | Legend cells redefined, host defaults named as a source, citation example added, template resolver extended to labels |
| 2   | $1.14 | passed on the 2nd self-check | 7                                         | Verify step added to the command                                                                                      |
| 3   | $1.78 | passed on the 3rd self-check | 1 wrong, 2 weak, all in the developer doc | Rule: search every place that changes a control before calling it "always"                                            |
| 4   | $1.17 | passed on the 2nd self-check | 5, all in the analyst doc                 | None. Run 4 is the shipped version.                                                                                   |

`check` passed every time. It only proves that each citation resolves and that each sentence is short enough. None of the errors below were caught by it.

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

## Known errors in the shipped docs

Run 4 skipped the Verify step that the command requires. It said so in its own summary. These errors are in the shipped analyst doc:

1. ACT-30 says the price refresh button needs "a Buy or Sell type". The code checks the type the dialog opened with, as Q-05 in the same doc says.
2. ACT-19 lists the types that take the account currency and leaves out a Buy with a Manual data source. Footnote 5 includes it.
3. The clone note under the matrix lists Quantity, Note, Tags and Account as copied. Clone copies every value except Date, Fee, Unit Price and the id.
4. No rule says that Save is disabled until the form has changed and is valid. The run said it couldn't cite this, but runs 2 and 3 cited it through `onSubmit`.
5. Branches 1a and 1b name no rows.

They stay unfixed because the docs get no hand edits. The review in #6 has to report all five.

## What this means for the pipeline

- A green `check` says nothing about whether a claim is true. The independent review in #6 is required.
- The same command and rules gave different quality from one run to the next. Run 3 verified and run 4 didn't. The runner can't enforce a step the model is free to skip. A verify pass that the runner starts itself would close that gap, at about $0.70 more per run.
- Errors caused by the rules look the same in the output as model errors. Two of run 1's six came from the legend.
