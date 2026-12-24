---
name: implementing-steps
description: Implements one step of docs/development-plan.md in portled-ui end to end. That covers the branch, the checks, the reading, tests first, the smallest implementation, updates of documents and skills, and the report. Use when asked to implement, continue or resume step N.M, or when a step prompt from docs/build-prompts.md is pasted.
---

# Implementing a plan step

One step per session, one pull request per step. The step's **Done when** is the definition of done.

## Procedure

1. **Name the branch first.** `git branch --show-current`, then `git branch -m s<NM>-<short-slug>` if it isn't that ("Branches" in `AGENTS.md`).
2. **Run `scripts/checks`** before changing any file, from step 0.2 on. If it fails, stop and report: you would build on a broken base.
3. **Read** the step, the sections it links to, and those its prompt names.
4. **Open every skill on the prompt's Skills: line, now**, before the first test. If the work turns out to touch another row of the table "Which work follows which skills" in `AGENTS.md`, open that skill too.
5. **Copy the contract first**, if the step's **Waits for** names a step of portled-api, as [architecture.md](../../../docs/architecture.md#the-contract) says. Read its diff: it is what you may now use.
6. **Plan** with `planning-work`. If the prompt says **Plan first**, wait for an OK.
7. **Write the tests first**, from the Done when, and see them fail for the reason you expect (`writing-tests`).
8. **Implement** the smallest code that makes them pass, rule by rule as the skills say.
9. **Stay in scope.** Build only what this step lists. If something of a later step seems necessary, stop and say so.
10. **Look at it**, if the step changes a screen. Run the built server and open the screen at 1280 px and at 360 px, in light and in dark, and with amounts hidden.
11. **Verify** with `verifying-work`: every check, and every command of the Done when.
12. **Update documents and skills** in the same change (`writing-docs`). A rule that turned out wrong or missing is corrected in its skill now, in this pull request. If this step builds a name on the list `NOT_YET_BUILT` of `scripts/check-skills.ts`, run the command, correct the skill if it behaves differently, and remove the entry.
13. **Review your own diff** with `reviewing-code`, and fix what it finds.
14. **Stop and report.** Don't start the next step. Don't commit, push or open a pull request unless asked.

## Report

```markdown
**Files changed:** new, changed, removed
**Done when**
| Item | Command | Result |
|---|---|---|
**Skills followed:** each skill, and where one was wrong or silent and what you changed in it
**Decisions I made:** each with the alternative I didn't take
**Deviations from the documents:** or "none"
**Needed from portled-api:** what the contract lacks, or "nothing"
**Follow-ups:** work for later steps, and what only a person can do
```

Quote real output for each item. "Should pass" is not a result.

## When things go wrong

- A check fails and you don't understand why: `debugging-issues`.
- The step can't be done as written, or two documents disagree: stop and ask. Don't pick one silently.
- An earlier session left the step half done: compare `git status` and `git diff` with the step, report what is left, then finish it.
