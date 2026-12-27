---
name: debugging-issues
description: Finds the root cause of a failing test, a failing check, a CI failure or unexpected behaviour in portled-ui before any fix is written. Use when something fails or behaves differently from what the documents say, and especially after a first fix didn't work.
---

# Debugging issues

Fix causes, not symptoms. A guessed fix that turns a test green usually moves the bug.

## 1. Investigate before changing anything

- Read the whole error, the stack and the exit code. Note the first failure, not the last.
- Reproduce it with the smallest command: one test by name, one `curl`.
- Check what changed: `git diff`, `git log -5`, the lockfile, the contract, and whether the build is newer than the code.
- Follow the bad value back to where it first went wrong: browser, action or loader, API client, stand-in or API. The `request_id` joins the log lines of one request.
- In the browser: `npm run test:browser -- <file>`, which builds the specimen first. A failure keeps its trace, and `npx playwright show-trace <trace.zip>` shows its network and console. `--repeat-each 20` finds out how often it fails.

## 2. Compare with code that works

Find a similar route or test that passes, and list every difference.

## 3. One hypothesis at a time

State it, make the smallest change that tests it, run. If it was wrong, take the change back first.

## 4. Fix

- A test that shows the bug and fails (`writing-tests`), then one fix at the cause, then all checks.
- After three failed fixes, stop. The design or your understanding of it is wrong. Say what you tried, and ask.

## Known traps

| Symptom | Check first |
|---|---|
| Every form gets `403` | `Origin` is `null` or missing: a `Referrer-Policy` of `no-referrer`, or a client that sends none, such as `curl` |
| `400` for every request | The `Host` isn't the public URL's: another port, or `localhost` for `127.0.0.1` |
| A form post to sign out does nothing in Chromium | `form-action` lacks the issuer's origin |
| The page looks right only after a moment, or the console names the policy | A `style` attribute, an inline script without the nonce, or an asset that became a `data:` URL |
| The build fails and names a `.server` module | A component or a shared module imports it. Use `import type`, or move the code. |
| `useLoaderData` is old after a change | The action answered `4xx` or `5xx`, or a `shouldRevalidate` returns `false` |
| A tool or a test passes `app/.server/` by | A pattern with `**`. Node.js and TypeScript skip a directory whose name starts with a dot, unless the pattern names it. |
| A check of the path never matches | `request.url` ends in `.data`. Use `url`. |
| A line in the server's output that isn't JSON | A library printed it: an error that passed `handleError`, `onError` or `answerFailure` by. It may quote data. |
| Middleware didn't run | A `404`, or a navigation without a loader. It does run before a `405`. |
| The layout's error page shows the general sentence for a refusal of the API | The route threw the error itself. In production it loses its class: throw `pageFailure(error)`. |
| A second `fetcher.submit` in a row seems to end without an answer | It was posted right after the first one ended: its promise can resolve before the page renders the new `data`. Know the answer by its ID, as `useSubmissions` of `app/forms/form.tsx` does. |
| A browser test hangs after `page.route` held a form post, or `page.evaluate` does while a page is leaving | Playwright waits for the navigation. Let the page tell what it saw, with `page.exposeFunction`. |
| People are signed out at random | `why` of `session.ended` in the log, and of the `session.renewed` before it. `expired` after `lost` or `rejected` is a renewal that failed, and `refused` is Keycloak's word. Then: a refresh token was used twice, or two session stores exist: one in the bundle and one imported beside it. In development, a reload of server code. |
| Signing in ends with "the ledger doesn't accept the sign-in" | The API answers `401` to a fresh token: audience, issuer, or `portled-ui` isn't among its user clients |
| `discovered metadata issuer does not match` | `discovery()` got the back-channel address instead of the public issuer |
| A test of the API client finds a second connection where the first was free | undici uses a connection again only in the next turn of the event loop. Let one pass with `setImmediate`. |
| An upload breaks off instead of answering `413` | The answer came before the body was sent. The count on our side has to stop first. |
| A click or a key does nothing in a browser test, now and then | The page wasn't hydrated: open it with `open` of `tests/browser/screen.ts`. Or a state changes only with an event that the browser sends later, such as `close` of a `<dialog>`. |
| A browser test shows an old page | `npm run test:browser` builds the specimen only. The build that ships needs `npm run build`. |
| Only the end-to-end test fails | `docker compose --project-name portled-e2e logs`, and the same for `portled-ui-e2e`. An old image: `scripts/e2e up` builds what has changed. |
| Keycloak asks "Do you want to log out?" | Another client is in that browser's session, such as `portled-cli` after a device code was approved there. Approve it in a browser context of its own. |
| A hydration error | A date, a random value or a locale in the first rendering |
| Passes locally, fails in CI | The time zone of the machine, or a test that needs the order of another. Run with `TZ=UTC`, the zone of CI, `TZ=Pacific/Kiritimati` and `TZ=America/Los_Angeles`. |

Never weaken a test, add a pause or a retry, widen the policy, or add a lint exception to make a failure go away.
