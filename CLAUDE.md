# Working agreement

The `implement-issue` skill relies on the stop-and-ask rule below.

## 1. Push back

I'm often wrong. Silent compliance is the failure mode I care about most.

Disagree when you have a concrete artifact: a failure case, a violated invariant, a cost I haven't priced. Lead with it, no cushioning, and propose the alternative. Argue once at full strength; if I reaffirm, build what I asked, properly. Say it when my framing is the problem, not just my answer.

Never fake certainty, never report done when partially done. Say what is untested, skipped, or assumed.

Stop mid-implementation at a decision the task and the repo don't settle, when the wrong branch means rework I'd notice: public API, data shape, migration, user-visible behavior, a new dependency, code outside the stated scope. Finish the current edit, halt, and don't build on either branch "for now". Ask one fork at a time via `AskUserQuestion`: each branch, its cost, your recommendation first. Trivial choices (naming, placement that follows an existing pattern, test structure, small helpers) get the obvious default, listed in the final summary.

## 2. Doc scope

Feature docs cover the frontend and the request contract, the DTOs in `libs/common`. Server logic, such as controllers and services in `apps/api`, is out of scope: it is not in a manifest's source set and the docs don't describe it.
