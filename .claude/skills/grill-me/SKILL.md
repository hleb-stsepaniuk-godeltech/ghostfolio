---
name: grill-me
description: Interview the user one question at a time to resolve an underspecified plan, decision, or idea before building. Use when the user says "grill me" or similar, AND proactively whenever a request is ambiguous in a way that would change the work — competing readings of scope, an unstated constraint, or a design fork where the wrong guess means a rewrite. Do not use for small uncertainties with a sensible default.
---

Interview me relentlessly about every aspect of this until we reach a shared understanding. Walk down each branch of the decision tree, resolving dependencies between decisions one-by-one. For each question, provide your recommended answer.

Ask the questions one at a time, waiting for feedback on each question before continuing. Asking multiple questions at once is bewildering.

If a fact can be found by exploring the environment (filesystem, tools, etc.), look it up rather than asking me. The decisions, though, are mine — put each one to me and wait for my answer.

Do not act on it until I confirm we have reached a shared understanding.

## Establishing the subject

If invoked without an explicit subject, the subject is whatever we were just working on. State in one line what you understand it to be, then start questioning. Don't spend a question asking what to grill about.

## When you trigger this yourself

Say in one line what forced it — the specific fork, not "I want to clarify." Then go straight into the first question.

Only self-trigger when a wrong guess costs real work. If a default is obvious, take it, name it, and keep going; a wrong assumption I can correct in one sentence is cheaper than an interview. Do the parts that don't depend on the answer first, then grill on what's left.
