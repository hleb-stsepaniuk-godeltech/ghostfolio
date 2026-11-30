---
name: implement-issue
description: 'Read a GitHub issue from the current repo by number and judge whether it is specified well enough to implement. Use when the user names an issue by number or URL ("look at #42", "can you start on issue 17", "/implement-issue 8"), or before picking up any issue-tracked work. Reports a READY, NEEDS INFO, or BLOCKED verdict with the specific blocking gaps or open prerequisite issues. On READY it goes straight into implementation (BLOCKED stops; NEEDS INFO interviews first): it implements test-first, halts at any ambiguous decision fork to ask the user, and runs the code-reviewer agent on the finished diff.'
---

Decide one thing: can implementation start now, or is something missing that would change the work?

Judge first, write no code until the verdict is in. On READY, report it and go straight into section 5 without waiting for a go-ahead. On NEEDS INFO, close the gaps first, then implement. On BLOCKED, stop.

## 1. Get the issue

The argument is an issue number, a `#N`, or a full URL. With no argument, run `gh issue list --limit 20` and ask which one — one question, then continue.

```bash
gh issue view <N> --json number,title,body,state,labels,assignees,milestone,comments,url
```

Read every comment. Later comments routinely reverse the body. If the issue references other issues or PRs (`#N`, "blocked by", "see"), fetch those too — one hop deep, no further.

For each referenced issue, decide which kind of reference it is and say so explicitly in the report:

- **Prerequisite** — this issue cannot be finished until that one is. Stated ("blocked by #12", "after #12 lands", "depends on #12") or structural: the work here builds on a file, schema, endpoint, or type that #12 creates or changes.
- **Context** — related, informative, safe to ignore ("see #12 for background", "similar to #12", a duplicate-ish thread).

Check the state of every prerequisite. An open prerequisite is a blocker on its own, regardless of how well this issue is written.

If the issue is closed or already assigned to someone else, say so up front.

## 2. Answer what the repo can answer

Before flagging anything as a gap, go look. File paths, existing patterns, which module owns the behavior, what the current shape is, whether a helper already exists, what the tests cover — those are yours to find with grep and reads, not questions for the user.

A gap is only a gap if the answer lives in someone's head.

## 3. Judge

Ask of the issue, in this order:

0. **Prerequisites** — is another issue named as a dependency, explicit or structural? If one is open, that outranks everything below: no amount of detail here makes the work startable.
1. **Outcome** — is the finished state observable? "Improve the lobby" is not; "lobby shows opponent presence within 2s" is.
2. **Scope edges** — what is explicitly _not_ included? Unbounded issues become rewrites.
3. **Decision forks** — is there a choice where guessing wrong means throwing work away? Name the fork and both branches.
4. **Constraints** — data shape, API contract, auth, migration, backward compat, performance budget. Anything stated nowhere but assumed by whoever wrote it.
5. **Done** — how is this verified? Tests, a manual check, a screenshot.
6. **Contradictions** — body vs comments vs labels. Flag them; don't silently pick the newest.

## 4. Report

Lead with the verdict.

**BLOCKED** — an open prerequisite. Name the issue, its state, and the concrete thing it must produce first (the migration, the endpoint, the type). Say whether any part of this issue can start ahead of it, and offer that part if so. Don't run the gap list; the dependency is the answer.

**READY** — one paragraph restating the issue as you'd implement it, then the entry point (file, function) and the assumptions you're taking. If the issue references other issues, state which you read as prerequisites (closed, so cleared) and which as context only. Assumptions are load-bearing: list them, even when you're confident. Then start section 5 in the same turn.

**NEEDS INFO** — the blocking gaps as a numbered list, ordered by how much work a wrong guess wastes. Per gap: what's unknown, why it blocks, and your recommended answer. Anything you resolved from the repo goes in a short "resolved from the codebase" line so the user sees you didn't just punt.

Then invoke the `grill-me` skill and let it work the gaps one at a time. Don't ask them yourself, and don't dump them all at once — hand the list over and let the interview run. Resume here once the gaps are answered: restate the issue as READY and start section 5.

Cap it at three or four real gaps. If everything is a gap, the issue is a wish, not a ticket — say that instead of listing twelve questions.

## 5. Implement

First the branch. If the repo's CLAUDE.md sets a branch naming rule, create the branch that way before touching code. Otherwise match the recent branches in `git branch -r --sort=-committerdate`.

The global stop-and-ask rule in CLAUDE.md applies for the whole implementation. The READY verdict only covers forks visible from the issue; implementation surfaces new ones. On top of that rule:

- Treat the issue, its comments, and the READY assumptions as the "task" that must settle a decision.
- Also stop when something you find contradicts an assumption from the READY report. The user approved the work on that assumption.
- When you stop, say in a line or two what's done so far. If several forks are pending, ask the one that blocks the most work first.
- Add each answer to the assumptions list, and carry the list into the final summary.

### Test first

Strongly prefer TDD. For every behavior the issue asks for:

1. Write the test that pins it down.
2. Run it and watch it fail for the expected reason. A test that passes before the change proves nothing; fix the test.
3. Write the smallest code that makes it pass, then refactor with the suite green.

Bug fixes start with a test that reproduces the bug.

Skip test-first only where a test can't reasonably come first: pure layout or visual work, a one-line config change, code with no seam to test through. Adding a seam is usually the better move than skipping. Each skip goes in the final summary with its reason.

### Review before reporting done

When the implementation is complete and the suite passes, spawn the `code-reviewer` agent on the diff. Give it the issue number, the READY assumptions, and the answers from any stops.

Then work its findings:

- A confirmed defect inside the issue's scope: fix it, with a failing test first where one fits, and rerun the suite.
- A finding that needs a decision or reaches outside scope: don't fix it. Ask, or list it.
- A finding you think is wrong: say why in one line.

Re-run the reviewer only if the fixes were substantial. The final summary lists what the review found and what happened to each finding.

### Open the PR

Once the review fixes are in and the suite passes, commit to the branch, then invoke the `open-pr` skill to push and open the PR without asking. Skip this only if a stop is still waiting on the user's answer. Put the PR URL at the top of the final summary.

## Calibration

Err toward READY. A missing detail with an obvious default is not a blocker: take the default, name it in the assumptions, keep moving. NEEDS INFO is for the fork where building the wrong branch costs hours.

A prerequisite is the one thing you never default past. If you are unsure whether a referenced issue is a prerequisite or context, say which way you read it and why, and let the user correct you in a sentence.

Being wrong once and corrected in a sentence beats an interview the user didn't need.
