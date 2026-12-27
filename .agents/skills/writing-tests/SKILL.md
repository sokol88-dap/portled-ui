---
name: writing-tests
description: How to write tests in portled-ui. Tests come first (red, green, refactor), in the right layer, with this repo's stand-ins for portled-api and Keycloak. The layers are unit, server and browser, and end to end against the real system. Use before writing implementation code, when a step's Done when names a test, when fixing a bug, or when adding or changing any test.
---

# Writing tests

[testing.md](../../../docs/testing.md) defines the layers, the stand-ins and the rules. This is the procedure.

## The loop

1. **Red.** One test for one behaviour. Run it and read the failure. It must fail because the behaviour is missing, not because of a typo, a missing build or a stand-in that wasn't prepared.
2. **Green.** The least code that makes it pass.
3. **Refactor**, with the test green. Then run the layer.

A test that passes on its first run proves nothing. If the code came first, take it out, see the test fail, and put it back.

**The server and browser layers test the build.** After a change of code run `npm run build` first, or you test the old one. `npm run test:browser` builds the [specimen](../../../docs/architecture.md#the-specimen) itself, and only that. So never start `npx playwright test` alone after a change.

## Pick the layer

| You changed | Test in |
|---|---|
| A function on values | `tests/unit/` |
| A header, a cookie, a redirect, a time limit, a renewal, a stream, a log line | `tests/server/` |
| A screen, a component, a form, focus, layout | `tests/browser/` |
| Something the stand-ins only claim about portled-api or Keycloak | [End to end](../../../docs/testing.md#end-to-end), one test for a journey |

## A test of dates

Each function of `app/dates/` is tested in `tests/unit/business-date.test.ts`. That file runs four times, in the machine's own time zone and in three fixed ones ([testing.md](../../../docs/testing.md#time-zones)), and every other test only in the machine's own.

## A server test

Start the server with `startServer` of `tests/support/server.ts` in `beforeAll`, stop it in `afterAll`, and ask it with `ask`, which can send any `Host`, `Origin` and method ([testing.md](../../../docs/testing.md#the-server-under-test)). A test of the log starts its own server, and calls `server.stop()` before it reads `server.output()`.

With [`StandInApi`](../../../docs/testing.md#portled-api), call `api.check()` in `afterEach`, and `api.stop()` in `afterAll`. What breaks the contract, and a call that nobody prepared, fails no test before that: the sender only gets a `501`.

With [`StandInKeycloak`](../../../docs/testing.md#keycloak) do the same, and call `keycloak.serves(server.publicUrl)` once the server has started. A route under the `signed-in` layout needs a person: `newPerson(api)`, `keycloak.signsIn(person)`, and `new Visitor(server).signIn(path)` ([testing.md](../../../docs/testing.md#signing-in)).

## A browser test

Take `test` from `tests/browser/test.ts`, which starts the server, and `open` and `checkScreen` from `tests/browser/screen.ts` ([testing.md](../../../docs/testing.md#the-browser-layer)). A page is opened with `open(page, path)`, never with `page.goto`: a click before React has the page does nothing, and the test fails now and then. A test that names the fixture `person` signs in by itself. A component is tested on the specimen, with `test.use({ specimen: true })`. To restart the server or to move its clock, take one of your own from `ownServer` of `tests/browser/own-server.ts`.

## An end-to-end test

One for a journey, in `tests/e2e/`, against [the real system](../../../docs/testing.md#end-to-end): `scripts/e2e up`, then `scripts/e2e test` as often as you like, then `scripts/e2e down`. After a change of `app/` run `scripts/e2e up` again, or you test the old image.

- `test` comes from `@playwright/test`. Make a person with `newPerson()` and sign them in with `signIn(page, person)` of `tests/e2e/keycloak.ts`. `loadDemo(browser, person)` of `tests/e2e/demo.ts` gives them the demo portfolio.
- Nothing may name a port, a project or a network of the usual stack. The addresses are in `tests/e2e/stack.ts`.
- What it shows about portled-api or Keycloak and a stand-in does otherwise is a mistake of the stand-in. Correct that too.

## Write it well

- Name the behaviour: `keeps the typed amount when the ledger refuses it`.
- Prepare only what the test is about, on top of `portfolio()`, and give it to the person with `holds(api, person, …)`. A new person has nothing recorded. Say each answer of the API in the test, so that a reader sees where a number comes from.
- Look things up by role and name, with texts from the catalog.
- Assert what a person sees **and** what the API got: `api.requests(person)`.
- Failures are the main part here. For each call a screen makes: refused, unreachable, outcome unknown where it changes something.
- Two things at once: hold the first at the stand-in, start the second, then let go. Never a pause.
- A security rule has a test that breaks it: the wrong `Origin`, another `Host`, no cookie, another person's cookie.
- After an action that was refused, `checkScreen(page, {refused: 422})` names the status that the test expects on the browser's console.
- After a save wait for the address of the next page first. The form says "Saved" too, until that page is there.
- End a screen's test with `checkScreen(page)`. It checks the page as it is, so call it again for another state, such as an open dialog.
- With amounts hidden, search `markup(page)` for each made-up amount, and first show that the search finds them while they are visible. Compare the list with every number that the visible page shows, as `specimen.spec.ts` does, or one is forgotten unnoticed.

## Never

- `sleep`, `waitForTimeout`, a retry, a longer time limit to get a test green.
- A mock of our own module, or of `fetch`. Prepare the stand-in.
- An accounting rule in a stand-in or a test. If the expected number has to be calculated, write it down as a constant.
- A snapshot of a whole page. It passes review unread.
- `test.skip` or a weaker assertion for a failing test.
- A real institution, person or statement.

## Bugs

Before a fix, write the test that shows the bug, in the lowest layer that can. Keep it.
