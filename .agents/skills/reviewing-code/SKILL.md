---
name: reviewing-code
description: Reviews a diff, branch or pull request in portled-ui, and handles review feedback received. Covers correctness, honesty of the numbers shown, security of sessions and server code, forms, accessibility, tests and scope. Use when asked to review, before reporting a step as done, or when responding to review comments.
---

# Reviewing code

A review finds the problems that matter, each with evidence. It is not a style pass: the linter, the compiler, Prettier and knip check that.

## Giving a review

### 1. Gather

The change (`git diff main...HEAD`, plus `git status`), the step with its Done when, and the documents it links to. **Open the same skills that the author had to follow**: those on the **Skills:** line of the step's prompt, or the rows of the table "Which work follows which skills" in `AGENTS.md`. Go through their rules one by one against the diff.

### 2. Check, in this order

1. **Correctness.** Trace one real input through loader or action, API client and screen. Compare each field with the contract: name, optional or `null`, unknown values.
2. **Honest numbers.**
   - No accounting: no sum, no value, no comparison of size, no rule about what counts or is clear. `a < b`, `sort` and `reduce` on amounts compile.
   - No figure looks complete, current or certain when it isn't: partial totals, old statements and quotes, unknown starting balances, `null`.
   - Amounts and dates go through their components.
3. **Security.**
   - New routes are under the `signed-in` layout. `root.tsx` shows nothing about a person.
   - What a loader returns: no token, no claim, no address, no more than the screen shows.
   - Nothing passes the gate by. No new header exception, no weaker policy, no request to another origin.
   - A redirect target from outside goes through `safeReturnTo`. Text of a document is never markup or an address.
   - Log events carry nothing on the forbidden list.
4. **Failure.** For each call: refused, unreachable, unknown, session gone. A change isn't tied to `request.signal` and isn't repeated. A refresh token isn't sent twice. A form keeps its key and its text.
5. **For everyone.** Native elements, names, focus after a change, 360 px, both colour schemes, hidden amounts. Look at the screen, don't only read it.
6. **Tests.** Each Done when item has a test that fails without the change, in the right layer. No pause, no mock of our own code.
7. **Scope.** Nothing for later steps, no unused code or library, versions exact and looked up. No test deleted without an OK.
8. **Documents and skills** changed with the code. A finding that no rule covers, and that the next agent would repeat, needs a rule in a skill in this pull request. No accepted ADR edited. The contract is a true copy.

### 3. Verify every finding

Read the code around it, run the test or a quick request. Drop what you can't back with a concrete failure or a rule.

### 4. Report

```markdown
**[Critical | Important | Minor] path/to/file.tsx:42: one-line summary**
What is wrong, and the rule it breaks: skill and rule, document section, or Done when item.
Failure scenario: a concrete input or state, and the wrong result.
Fix: the smallest change that resolves it.
```

- **Critical:** a wrong or misleading number, something recorded twice or lost, another person's data, a token outside the server, a broken check.
- **Important:** a deviation from the documents, a missing test, a screen that some people can't use.
- **Minor:** naming, clarity.

End with one line: ready, ready after the listed fixes, or not ready. If nothing survived verification, say so.

## Receiving a review

- Read every comment before changing anything. Check each against the code and the documents: a reviewer can be wrong.
- If it's right, write a test that fails because of it, fix, run the checks. One finding at a time.
- If it's wrong, say why with evidence. If it's unclear, ask.
- Report what changed and how you verified it.
