---
name: verifying-work
description: Requires fresh evidence before any claim that work in portled-ui is done, fixed or passing. Run the checks and the Done when commands, read the full output and the exit codes, look at the screen, then report. Use before saying a step is complete, before committing, pushing or opening a pull request, and whenever you are about to write "should work".
---

# Verifying work

A claim without a command and its output is a guess.

## The gate

For every claim: name the command that proves it, run it now and in full, read the output and the exit code, then state the result with the evidence. A run from before your last change doesn't count.

## What to run

- `scripts/checks`, to its last line. It installs, builds and tests from scratch.
- Every command that the step's Done when names.
- The [end-to-end tests](../../../docs/testing.md#end-to-end), `scripts/e2e up && scripts/e2e test` and then `scripts/e2e down`, for a change to signing in, the API client, the image, Compose, the demo portfolio or the pinned commit.
- For a screen: open the built server and look, at 1280 px and 360 px, light and dark, with amounts hidden. For a component, `npm run specimen` does that. Use the keyboard alone once.
- For a bug: take the fix out, see the test fail, put it back.

## Read the output

| Claim | Evidence that counts | Not evidence |
|---|---|---|
| Checks pass | The last line of `scripts/checks` and exit code 0 | One layer passing |
| Tests pass | The number passed, none failed, **none skipped or flaky** | "The file I changed passes" |
| It works in the browser | A browser test against the build, and your own look | The development server, which has a looser policy and no bundle |
| It works with the real API | The end-to-end run | Tests with the stand-ins, which say what they were told |
| No token reaches the browser | `tests/server/browser-bundle.test.ts`, and the response read | "It's in a `.server` file" |

## Red flags

- "Should", "probably" or "done" before a command ran.
- A partial run reported as a full one.
- A build older than the code.

If something can't run here, for example without Docker, say so and name what remains unverified.
