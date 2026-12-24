---
name: writing-docs
description: Updates portled-ui's documents, plan, prompts, ADRs and agent skills in their house style, in the same change as the code. Use when a change alters anything described in docs/ or in a skill, such as a command, a layer or a convention, when recording a decision, or when editing AGENTS.md, a skill or the README.
---

# Writing docs

The documents are the design. When the code drifts from them, one of the two has a bug.

## When to update

- The design changed while you built it: the document, in the same change.
- **A command, a layer, a path or a convention changed: every skill that names it, in the same pull request.** `grep -rn "<old name>" .agents AGENTS.md docs` finds them, and `node scripts/check-skills.ts` finds paths and scripts that don't exist.
- **A rule of a skill was wrong or missing: the skill, in the pull request that found it.**
- You learned something the next agent would get wrong too: one line in the skill it belongs to, or a row in the traps of `debugging-issues`. Not a story of what happened.
- A new variable, log event, cookie or header: its table in `docs/architecture.md`.
- A command that an operator runs, or an image that is pinned: `docs/operations.md`.
- A stage passed in CI: the status table in `docs/README.md`.
- A decision the documents don't cover: your report. If it shapes more than this step, an ADR.
- A fact that belongs to another service: a link to its document, never a copy.

## Never change

- `docs/vision.md`: agreed with the user.
- [The contract](../../../docs/architecture.md#the-contract): only replaced by a newer copy.
- An accepted ADR. A new one supersedes it, and the table in `docs/README.md` says so.
- The number or meaning of a step that is merged. New work gets a new number, such as 4.2.1.

## ADRs

`docs/decisions/NNNN-<slug>.md`, with `# ADR-NNNN: <decision>`, these lines, and the sections Context, Decision, Consequences, Alternatives considered:

```markdown
- **Status:** Accepted, <date>
- **Impact:** critical or routine
- **Decided by:** user or architect
```

Critical is, and nothing else:
- a service boundary, or who owns which data
- the language, the framework or the main datastore
- identity, a trust boundary, or personal or financial data leaving the system
- breaking a contract, or superseding an accepted ADR or the spec. An addition to a contract is routine.
- a paid service, a hosting target, or a vendor that is hard to leave
- moving existing code, configuration or data to another repository

An agent doesn't make a critical decision: stop and ask.

## Style

- Plain English: short sentences, active voice, present tense, one idea each. State the rule, then the reason.
- Tables for facts of one shape, lists for steps and rules, `bash` blocks for commands.
- Link to the exact section, and check that the anchor exists.
- Name things as the code does.
- No marketing words, no filler, no promises about the future.
- **Prompts:** each step's prompt has `Read:`, then `Skills:`, then `Focus:`. `Skills:` names the skills that the step follows, and why where it isn't obvious. The check takes every word with a hyphen on that line for a skill, unless it is part of a path or follows an article, as in "the stand-in".
- **A skill may name a command or a path that doesn't exist yet** only with an entry in `NOT_YET_BUILT` of `scripts/check-skills.ts`, which names the step that builds it. That step removes the entry. After Stage 0, link to the section of a document instead where you can.
- Skills: a rule only if a reviewer or a check can tell whether code follows it, and an agent would get it wrong without. Leave out what the linter enforces.
- The repository is public: made-up data, Bank A and Broker C.
