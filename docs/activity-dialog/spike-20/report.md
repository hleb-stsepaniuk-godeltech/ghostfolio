# Spike #20: review recall on real errors

Each Opus full review finds 59 to 74% of the real errors that the three Opus runs found between them. Every run finds all five known errors. Question 3 runs, since recall is below 100%.

Data: the six full reviews of base `834b3e56` in `runs/`, three with `claude-opus-5-5` and three with `claude-sonnet-5-5`. `labels.json` holds one entry per distinct issue with its label, the code that decides it and every flag that reports it. `node docs/activity-dialog/spike-20/recall.ts` checks that each flag of each run is in exactly one issue and prints the tables below.

## 1. Labels

The 112 Opus flags and 83 Sonnet flags make 65 distinct issues. 56 are real and 9 are not. The issue counted 54 Opus flags by item. I count by issue, since one item can hold two unrelated defects (`analyst.md:94`, `:112`, `:122`, `:133`) and one defect can be reported at two items (`developer.md:41` and `:68`).

Real means the #6 definition of unsupported holds against the code and `docs/doc-rules.md`. A rule violation counts, the way known error 5 does. 5 real and 7 not-real issues were close calls and are marked `borderline`. The "clear real" column below drops the 5 borderline real ones, and recall barely changes.

The 9 not real:

- K01: no branch for closing through browser navigation or a changed id. The Flow rule asks for a branch per check that sends the user away.
- K12: DTO failures on `symbol` or `customCurrency` mark no field. Neither one is a field the user sees.
- K21, K26: behaviour the doc already defers to code outside the source set.
- K39: type rules overwrite loaded values on open. DEV-02 and Q-01 cover it.
- K40, K53, K62: wording read stricter than the doc's own terms.
- K63: a DTO mapping gotcha that no rule asks for.

10 real issues were found only by Sonnet runs. 8 are citation gaps: an uncited second clause, or a Map role with one citation for several jobs (K31, K35, K42, K43, K45 to K47, K50). The other two, K41 and K65, are borderline.

## 2. Per-run recall

| Run      | Flags | Recall, all real | Recall, clear real | Recall, Opus-found real | Not-real issues flagged |
| -------- | ----- | ---------------- | ------------------ | ----------------------- | ----------------------- |
| O1       | 39    | 33/56 (59%)      | 32/51 (63%)        | 33/46 (72%)             | 3                       |
| O2       | 43    | 34/56 (61%)      | 33/51 (65%)        | 34/46 (74%)             | 5                       |
| O3       | 30    | 27/56 (48%)      | 26/51 (51%)        | 27/46 (59%)             | 1                       |
| S1       | 28    | 23/56 (41%)      | 21/51 (41%)        | 16/46 (35%)             | 3                       |
| S2       | 26    | 19/56 (34%)      | 18/51 (35%)        | 17/46 (37%)             | 3                       |
| S3       | 29    | 23/56 (41%)      | 23/51 (45%)        | 21/46 (46%)             | 5                       |
| O1+O2+O3 |       | 46/56 (82%)      |                    |                         |                         |
| S1+S2+S3 |       | 37/56 (66%)      |                    |                         |                         |

The denominator only holds errors some run found. Errors no run found are missing from it, so true recall is at most these numbers.

The Opus runs disagree mostly because each one misses real errors. Of the 27 real issues that one or two Opus runs missed, 3 are borderline. Each run also flags 1 to 5 not-real issues, so strictness accounts for little of the spread.

Misses don't cluster late in the docs. Mean Opus recall is 70% in Flow, 67% in the matrix, 71% in Rules, 50% in the developer Map and 67% in Gotchas. Peak context in O3 was 106k of 1M, so the reviewer had room to spare at the end.

Some single-run finds are behaviour errors that no rule check would catch:

- K61, only O2: setting `type` at open re-validates `searchSymbol`, which runs the asset lookup. In a clone it overwrites both currencies and the data source with the fetched asset's, which also undoes footnote 5's account currency for a Manual Buy clone. Read from the code, not reproduced in the app.
- K24, only O3: picking a Manual asset while Type is already Buy leaves the search shown. ACT-10 says a Manual Buy hides it.
- K10, only O2: branch 3h leaves out four things Valuable changes.

## 3. Split review

Pending.
