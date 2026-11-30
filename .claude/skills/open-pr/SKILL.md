---
name: open-pr
description: Write a pull request description that carries only what the diff and the linked issue do not, then open the PR. Use whenever work is finished and ready to become a PR, when the user says "open a PR", "write the PR description", or asks to push a branch for review. Also use to rewrite an existing PR body.
---

The reviewer already has two documents: the issue and the diff. The body is the third one, and it is worth writing only where it says something neither of those does.

Almost everything that makes PR bodies long fails that test. The summary of what changed is the diff. The motivation is the issue. The acceptance criteria are the issue. A test count is the diff. "All checks pass" is CI.

What is left is small and it is the only thing worth writing: where reality diverged from the plan.

## 1. Gather

```bash
git log --oneline main..HEAD          # or the real base
git diff main...HEAD --stat
gh issue view <N>                     # every linked issue, and its comments
gh pr list --state merged --limit 5 --json title,body   # house style
```

Read the issue in full before drafting. You are reading it to find what it already says so you can refuse to say it again, not to summarize it.

If the branch has no linked issue, sections 2 and 3 collapse: with no plan to diverge from, the body explains the change itself, still without narrating the diff.

## 2. The rule

**Anything already in the issue is banned from the body.**

Including reasoning you re-derived yourself while implementing. This is the failure mode that survives every other instruction. You work through the same tradeoff the issue worked through, reach the same conclusion, and write it up as a finding. It is not a finding. It is the issue, retyped.

Before keeping any sentence, search the issue for its content. Not its wording, its content. A paraphrase is a duplicate.

Concretely, these all belong to the issue and never to the body:

- why the feature is wanted, what was broken before
- the chosen approach, when the issue chose it
- the rejected alternative and why, when the issue rejected it
- constraints, invariants, ordering guarantees the issue specified
- known flaws the issue already named as inherited or accepted
- the scope checklist

## 3. Structure

No fixed template. Write the sections that have content, in this order, and skip every one that does not.

**Opening.** `Closes #N` (or `Part 2 of #N` plus `Closes #M` when it is a split), then one sentence saying what now works that did not. Two lines total. If nothing is visible to a user yet, say that instead.

**Where this diverged from the issue.** The mandatory one. The issue is a plan written before the code was read, so it is wrong somewhere, and that delta is the reason the body exists. Look for:

- a premise that turned out false
- scope the issue said was untouched that had to be touched
- a decision reversed, and what forced it
- something the issue asked for that is deliberately not here

One paragraph or one bullet each, naming what forced it. If genuinely nothing diverged, write "Built as specified" and move on. Do not invent a divergence to fill the section.

**Consequences worth accepting knowingly.** Things that are correct, intended, and will still surprise someone. A deleted account's name persisting in someone else's history. A stored row shape that no longer parses. State that re-derives differently than it used to. Only if the issue did not already name it.

**Worth a look in review.** Where you want eyes, and why. A hand-built fixture the real code paths could not have produced. A race left unfixed on purpose with the reason it is unreachable today. A judgment call you would defend but not confidently.

**Not in here.** Work the reader might expect in this branch and will not find, with where it went. An issue number is a better answer than a promise.

Headings are optional. Under about 300 words, prose beats five one-paragraph sections.

## 4. Never

- A "Changes" or "What changed" section that walks the file list. That is `--stat`.
- A summary of the issue's problem statement.
- The issue's reasoning in your own words.
- "All checks pass", "lint and typecheck pass", a test count, a list of what the new tests cover.
- A closing summary that restates the body.
- Emoji headings, a "Summary" heading over the first paragraph.
- Any attribution to Claude, Anthropic, or Claude Code. No trailer, no footer, no session link.

## 5. Verification, the narrow case

Include it only when the reviewer cannot confirm the change from CI plus reading the diff. Then it is worth more than anything else in the body.

Qualifies:

- the package has no test environment for this code, so the real check is manual: say exactly what to click and where it breaks
- a non-obvious test setup a reviewer would otherwise flag as a mistake
- a step that has to happen at merge: a migration to run, an env var to set, an order between this PR and another

Does not qualify: that you ran the suite, that it passed, how many tests exist.

## 6. Title

If the repo's CLAUDE.md sets a title rule, follow it exactly; the squash commit may be built from the title, so it outlives the PR. If that rule requires an issue per PR and the branch has none, stop and say so before drafting.

Otherwise match the convention in the last few merged PRs. If they are plain imperative sentences, write one. If they carry a conventional-commit prefix or a ticket key, carry it.

A trailing `(#N)` is a reference, not a closing keyword. GitHub closes nothing from a title. Always put `Closes #N` in the body.

## 7. Repo template

If `.github/PULL_REQUEST_TEMPLATE.md` exists, follow its sections, then delete every section that would only hold duplicated or filler content. An empty heading is worse than a missing one. If the template forces a section that section 4 bans, keep the heading and put the one honest line under it, not the ritual.

## 8. Before opening

1. Re-read against section 2 with the issue open. Cut what duplicates.
2. Confirm `Closes #N` is in the body text.
3. Push, then `gh pr create --title ... --body-file ...` straight away. No draft for approval; the user edits the live PR if they want changes.
4. Report the URL.

To rewrite an existing PR, same process, then `gh pr edit <N> --body-file ...`.

## Calibration

Short is the correct outcome. A branch that implemented a well-specified issue exactly as written deserves three lines: `Closes #N`, what now works, "built as specified". That is not a lazy body, it is an accurate one, and it tells the reviewer to go read the diff, which is what you want.

Length is earned by divergence. A body that runs 500 words because the issue's premise collapsed and three decisions got reversed is doing its job. A body that runs 500 words on an issue that went exactly to plan is the failure this skill exists to prevent.

If you cannot find anything to say that is not in the issue, that is the answer. Write the three lines.
