---
name: planning-work
description: Plans a change in portled-ui before any code is written. The change can be a step from docs/development-plan.md, a bug fix, a refactor or a document. Use when asked to plan, when a step prompt says "Plan first", when a task touches more than one route or both server and browser code, or before implementing anything whose approach isn't obvious.
---

# Planning work

A plan is a short contract that can be checked before any code exists: which files change, which tests prove it, and which decisions are yours.

## 1. Gather context

- Read the step in `docs/development-plan.md`, the sections it links to, and those its prompt names. In long documents, read only the relevant sections.
- Look at the tab of `docs/mockups/screens.html` that the step names.
- Look up each call the step uses in [the contract](../../../docs/architecture.md#the-contract): parameters, body, answers. If a field the step needs isn't there, stop and say so. Don't guess a name.
- Open the skills on the prompt's **Skills:** line, or those of the table "Which work follows which skills" in `AGENTS.md`. The plan follows them.
- Check the ADRs in `docs/decisions/` that the step touches.
- Read the code that exists. Reuse it rather than writing a parallel version.
- If two sources contradict each other, stop and ask.

## 2. Write the plan

Leave out a section only when it would be empty.

```markdown
## Plan: <step N.M or the change>
**Goal.** One sentence: what a person can do, or what is true, when this is done.
**Files.** Each path, new or changed, with what it holds and its main functions with their types
**Tests first.** For each Done when item: file, test name, layer
**Data.** Which calls a loader or an action makes, what it returns to the browser, and what it leaves out
**What can go wrong.** Each refusal the API can give here, with its path and reason, and where it is shown. Then: API unreachable, outcome unknown, session gone.
**Text.** The new keys of the catalog
**Decisions I'll make.** Each with the alternative
**Not in this step.** Work that belongs to a later step
**Checks.** The commands that prove it
```

## 3. Rules

- **Be exact.** Real paths, functions and types. "Handle errors" is not a plan item. Say which error, and which test covers it.
- **Make the smallest plan that meets the Done when.** Nothing for later steps, no library this step's code doesn't use.
- **Fit the layout** of `docs/architecture.md#source-layout`. Say what runs on the server and what in the browser.
- **If the plan needs a sum, a grouping or a rule about money**, it is wrong. Find the call that gives it, or report that the API lacks it.

## 4. Check it, then hand off

- Every Done when item maps to a test. Every file is needed by one. Names agree across the plan.
- If the prompt says **Plan first**, show the plan and wait for an explicit OK. Otherwise state it briefly and go on with `implementing-steps`.
