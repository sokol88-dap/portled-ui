# Testing

What is tested where, what is real in each layer, and how to run it. The reasons are in [ADR-0007](decisions/0007-test-layers-and-stand-ins-over-http.md).

## Layers

| Layer | Directory | Runs | Real | Replaced |
|---|---|---|---|---|
| Unit | `tests/unit/` | Vitest, the projects `unit*` | The function | The clock, where one is needed |
| Server | `tests/server/` | Vitest, project `server` | The built server as its own process, HTTP, time limits. The API client alone is imported by its own test, which sets shorter limits. `scripts/load-demo.ts` runs as a process too. | portled-api and Keycloak, by [stand-ins](#stand-ins) |
| Browser | `tests/browser/` | Playwright in Chromium | The built server, hydration, the content security policy, focus, layout | The same |
| End to end | `tests/e2e/` | Playwright in Chromium | Everything: the image, portled-api at a pinned commit, Keycloak, PostgreSQL, the object store | The extractor, by portled-api's controlled one |

**Which layer.** The lowest one that can fail for the right reason:

| What you test | Layer |
|---|---|
| Format, parsing, the text catalog, dates, what a form does with an answer, the rules of the source layout | Unit |
| Headers, cookies, redirects, who may ask what, renewing, time limits, streams, logs | Server |
| What a person sees and does: a screen, a form with its refusals, the keyboard, 360 px, a draft after a reload | Browser |
| That portled-api and Keycloak behave as the stand-ins do, for each journey once | End to end |

A step adds its layer's harness when it is the first to need it: 0.2 unit, 0.3 server, 0.5.1 browser, 1.3.1 end to end.

The check of the skills, `scripts/check-skills.ts`, has tests of its own in `tests/skills/`. They run with Node.js alone, `node --test tests/skills/*.test.ts`, because they are older than the toolchain.

## Time zones

No time zone touches a business date, and a test on one machine can't show that. So `npm run test:unit` runs `tests/unit/business-date.test.ts` four times: in the machine's own zone, and as the Vitest projects `unit UTC`, the zone of CI and the one that a moment names, `unit Pacific/Kiritimati`, 14 hours ahead of it, and `unit America/Los_Angeles`, behind it and with a change of clocks. `vitest.config.ts` sets `TZ` for each and tells the test what the clock has to say there. The first test of the file fails if the zone isn't in force.

## The server under test

`tests/support/server.ts` starts the built server as a process and asks it over HTTP. It uses Node.js's own modules only, so that the server layer and the browser layer can share it.

- `startServer(environment)` takes a free port, sets the public URL to match, and resolves once `/health/ready` answers. The process gets what the test gives and nothing of the shell, so a developer's own settings change no result. A test that needs portled-api or Keycloak gives the addresses of its stand-ins. Otherwise they are at a port that `fetch` never opens, so no test reaches a service that runs on this PC. `vitest.config.ts` gives the same ones to the tests that import `app/.server/config.ts`.
- **A restart.** A test that gives `PORTLED_UI_LISTEN__PORT`, the port of a server that it has stopped, starts that one again at the same address.
- **A clock that a test moves.** `startServer(environment, MOVING_CLOCK)` and `elevenMinutesLater(server, keycloak)` of `tests/support/moving-clock.ts` end a sign-in and an access token without waiting. The clock of the stand-in moves with the server's. Without it the server would refuse the next ID token as too old, so leave it out only if none follows. `movingClock(untilMidnight())` starts the server shortly before midnight in UTC, and the clock of its stand-in has to be moved as far.
- `ask(server, {method, path, headers, body})` sends one request with `node:http`, because `fetch` can't set `Host`. It sends the public URL's `Host` unless the test gives another one, or `null` for none. It reuses connections through a shared keep-alive agent by default; pass `agent: false` for a connection of its own, or another `agent`.
- `server.stop()` sends `SIGTERM` and waits for the end. `server.output()` is what the process wrote. **A test of the log stops the server first**: then everything has been written, and there is nothing to wait for. `logOf(server)` does both, and gives the lines.
- `launch(environment)` is for a start that has to fail. It adds nothing, so a required variable can be missing.
- Both take `["--specimen"]` as their last argument, for the build of the [specimen](architecture.md#the-specimen).

A test file starts one server and stops it at its end. A test about the start, the stop or the log starts its own.

## The browser layer

`playwright.config.ts` runs `tests/browser/*.spec.ts` in Chromium.

- **`test` comes from `tests/browser/test.ts`**, not from Playwright. It starts a server with its two [stand-ins](#stand-ins) once for each worker, on the build that ships, and a test opens paths on it. After each test it takes back what the test changed at the stand-in for Keycloak, and fails the test for whatever either of them was asked wrongly. `test.use({ specimen: true })` at the top of a file takes the [specimen](architecture.md#the-specimen).
- A failed browser test attaches `keycloak-timings`. It records the worker's key setup time and maximum event loop delay sampled during the test, plus when the stand-in saw discovery, token or signing-key requests and whether their responses finished. No request or response data is included. Set `PORTLED_TEST_AUTH_TIMINGS=1` to collect the same attachment on passing tests during a diagnostic run.
- **A test that restarts the server, or moves its clock**, takes one of its own from `ownServer(api)` of `tests/browser/own-server.ts`.
- **`person`** is a fixture: somebody new, whom portled-api knows and Keycloak signs in without a page. With it `open(page, "/")` signs in by itself. They have nothing recorded, until the test calls `holds(api, person, portfolio())`.
- **The browser is in UTC**, as `playwright.config.ts` says, whatever the machine's zone is. Elsewhere the frame has a line about the local day for some hours. A test about it sets `timezoneId` and the clock.
- **`open(page, path)`** of `tests/browser/screen.ts` opens a page and waits until React has it. After a bare `page.goto` a click can come too early, and then does nothing. `untilHydrated(page)` waits alone, for a page that was opened with the back button, or whose scripts a test has held back.
- **`checkScreen(page)`** makes the [shared checks](#rules) of the screen as it is at that moment. With a dialog open it walks through the dialog. `screen.spec.ts` proves it on pages that break one rule each. The browser writes a line to its console for each action that answers with a `4xx` or `5xx`. `checkScreen(page, {refused: 422})` lets through as many of them as the page's own action has answered with that status, and nothing else. A test that has seen two refused statuses names both, `{refused: [502, 409]}`.
- **`markup(page)`** gives the page with its attributes and its title, without the scripts, to search for amounts that have to be hidden.
- `npm run test:browser` builds the specimen every time, so an old one is never tested. The build that ships comes from `npm run build`.

## Stand-ins

They live in `tests/support/`, serve HTTP on a free port, and run in the test's process, so that a test can change what they do in the middle of a request. Each worker of Vitest and Playwright has a pair, with a server of its own that is started once. `api-client.test.ts` starts one for each test, because most of them break its connections.

### portled-api

`StandInApi` of `tests/support/stand-in-api.ts`. `StandInApi.start()` gives one, and `api.url` is its address without `/api/v1`.

- `api.for(person).answers("GET /portfolio/summary", body)` sets the body of the call's `2xx` answer for one person, or a function of the request that gives it. The last one counts. A third argument has headers that the contract lacks, such as the type of a file. With `transfer-encoding: chunked` among them nothing tells the length of the body. The person is the `sub` of the token, which the stand-in reads without checking it. `api-client.test.ts` makes up such a token itself. Such a function can throw a `Refusal(status, reason, details)` to refuse that one request. `refuses(call, status, reason, details, headers)` makes an error envelope, with headers such as `Retry-After` if they are given.
- `api.for(person).sends(call, status, body, headers)` is for what the contract doesn't describe: a `500`, a proxy's `502`, a body that isn't JSON. It is sent as it is, and nothing checks it. The request still has to hold to the contract.
- A call has the name that `Calls` in `app/contract/api.ts` gives it: the method, and the path without `/api/v1`. The compiler knows which answers each call has.
- **What breaks the contract fails the test, once the test asks.** The request comes from another process, so nothing can be thrown at its sender. The stand-in notes what is wrong, answers `501` with the same words, and `api.check()` throws an error that names all of it, each with its call. **Call `api.check()` in `afterEach`**, and `api.stop()` in `afterAll`, which throws what nobody checked.
- That is a call that the test didn't prepare for this person, and a request that the contract doesn't allow: no token with a person, an unknown path, method or query parameter, a parameter given twice or missing, a value or a body that the schema refuses, a body that isn't sent as `application/json`.
- **An answer is checked too**: one that is given as a value where it is given, so that line throws, and one that a function gives once it is sent. It may not have a field that the contract lacks. The contract lets answers grow, but in a test such a field is a misspelt one, or one of a newer contract.
- The contract is `docs/contracts/portled-api-v1.json`, read by Ajv in its 2020-12 form.
- `api.requests(person)` lists what came in and held to the contract: call, path, query, headers without the token, body, and `connection`, the client's port, which is the same for two requests on one connection. A test counts requests with it, or checks an `Idempotency-Key`.
- Failures of the connection. The last four meet the next request of a call, whoever sends it, and give a `reached` that resolves when it has come, and a `left` that resolves when its connection has closed. As long as the test doesn't close it, that shows that the client has given up:

  | Call | Does |
  |---|---|
  | `refuseConnections()`, `acceptConnections()` | Nothing listens on the port, so a client gets `ECONNREFUSED`, and then the same port is there again |
  | `hangAfterRequest(call)` | No answer, and the connection stays open |
  | `closeAfterRequest(call)` | The connection closes once the whole request has come |
  | `cutBody(call)` | The status, the headers and the start of the body. Then the connection closes. |
  | `holdBody(call)` | The status, the headers and the start of the body. The rest waits for `release()`. |

- **A change that was recorded and whose answer was lost** is `cutBody`: the stand-in has given its answer, and the client never gets it whole. After `closeAfterRequest` and `hangAfterRequest` the stand-in never ran what answers the call, so nothing was recorded.
- `refusesToken(token)` answers `401 invalid_token` to each request with exactly this token, so the next one of the same person works.

- **It sends JSON, and bytes for a file**, `answers("GET /imports/{import_id}/file", bytes)`. A refusal of that call is JSON. It takes JSON only: an upload counts as broken until step 4.1.1 needs it.
- **It doesn't calculate.** If a test needs a balance after an entry, the test says what the balance is.
- `tests/support/portfolio.ts` has one made-up portfolio that fits together: Bank A, Broker C and Broker D, Pension fund P, a wallet, and Bank E in Canada, with the amounts of the approved screens. `portfolio()` gives a new one each time. A test changes what it is about, and `holds(api, person, …)` has the stand-in answer with it. The settings and the institutions are answered as they are at the time of the request, so an answer that a test prepares for a change can change them. The list of accounts is as it was when `holds` was called, so a test that makes an account answers the list again. The positions are the holdings of the summary without their values, on whichever day. The assets screen asks for them when there is an account and no holding is a [balance](architecture.md#the-guide-of-the-first-day). `nothing()` is what somebody has who has just come. The holdings are the same for whichever day is asked for. A step that uses more of the contract adds it there.
  - Each holding has its value and its key in each grouping, and the totals, the groups and the quotes stand beside them. All are written down: a test that changes the holdings also says what they come to, as far as it looks at it. The values are the same in whichever currency they are asked for.
  - **The total is 19,859.07**, and not the 19,859.08 of the approved screens. That is the sum of three rounded groups. The API rounds the exact sum once: 1,007.4074 + 15,866.6667 + 2,985 = 19,859.0741.
  - **The operations are written down for each account**, page by page and the newest first, and the openings beside them. The list without an account is that of `""`. The stand-in leaves out of a page what the other filters don't match, and works nothing else out. `operation`, `leg` and `opening` make one. An operation without legs is a voided one. `cursorOf(1)` is the cursor of the second page, and the ledger refuses one that no page has. An account that the portfolio lacks is `not_found`.
  - **What the ledger says of one operation** is in `details`: `detail` makes it, with `revision` and `excerpt` for its versions and its evidence. An operation that is only in a list was entered by hand. Every `excerpt` is from one import, `STATEMENT`, and `hasFile(api, person, {name, type, bytes})` gives that its file. `statements` has the balances that a holding names by their ID, and `recorded` makes one. Those of the portfolio share an ID, so a test that opens or replaces one gives it its own. The stand-in records nothing: a test of a form that does writes the handler that changes the portfolio, as `tests/browser/balances.spec.ts` does.
  - **What was recorded as quotes** is in `recordedQuotes`, and `recordedQuote` makes one. `GET /quotes` answers with those that the query matches. The summary doesn't look at them, so a test that enters a rate also says what the holdings come to then. It prepares `POST /quotes` itself.
  - **Operations that are recorded under an `Idempotency-Key`** are taken by `keeps(api, person, mine)` of `tests/support/operations.ts`, which keeps keys as portled-api does: a refused one is forgotten, the same key and body get the first answer again, and another body gets `409`. `before` refuses ahead of the key, as a check of access does, and `refuse` after it.
  - **The currencies and countries are the same for every test.** The server under test keeps the first answer for a day and gives it to everyone, so a test with a list of its own would change others or see nothing of it. A test about the lists starts a server of its own, as `tests/server/reference-lists.test.ts` does.

### Keycloak

`StandInKeycloak` of `tests/support/stand-in-keycloak.ts`.

- **The order of a start.** `StandInKeycloak.start()` comes first, because the server needs its `environment()`, the three variables `PORTLED_UI_OIDC__*`. After `startServer` the test calls `keycloak.serves(server.publicUrl)`. From then on the stand-in knows the two registered addresses. A sign-in before that is a mistake.
- **What it is asked wrongly fails the test, once the test asks**, as at the stand-in for portled-api: `keycloak.check()` in `afterEach`, `keycloak.stop()` in `afterAll`. That is another redirect address, a sign-in without PKCE, `state` or `nonce`, another verifier, an `id_token_hint`, a path that its address doesn't serve, and another client secret, unless the test has called `changesSecret()`. `keycloak.reset()` takes back what a test changed.
- It answers discovery, authorization, token, keys, revocation and end-session, at the paths of the real one. The authorization endpoint signs in the person that `signsIn(person)` named, without a page, and keeps a session by a cookie of its own. `signIns(person)` tells for each sign-in whether a password would have been asked for.
- As the real one with a dynamic back channel: `issuer`, the authorization, the end-session **and the revocation** endpoint name the public address, the token endpoint and the keys the address that was asked. Both addresses are free ports of `127.0.0.1`. **The public one serves only what a browser opens.** A call to any other path there, such as a revocation that wasn't sent to the back channel, fails the test.
- An ID token can be signed with a key that isn't among the published ones, `signsWithUnpublishedKey()`, or carry another nonce, `givesNonce(nonce)`. The discovery document can name another issuer, `namesIssuer(issuer)`.
- **Revoking the refresh token ends the session**, if a test hasn't said with `sharesSession(person)` that another application shares it. Then the end-session endpoint leads straight back. If one shares it, that endpoint shows a page that asks, and only its button ends the session. As long as a session is there, the next sign-in goes through without a password.
- Tokens are signed with an RSA key made for the run, with `node:crypto`. Lifetimes are set by the test, `tokensLive({access, refresh})`, so nothing waits for five minutes. With `access: 30` a token is due for a renewal and still good. The callback, the first page and its calls then renew it already, so count from after the sign-in. `issued()` lists every token, to search answers and logs for them, and `revoked()` those that were revoked.
- `movesClock(milliseconds)` sets its clock ahead. `reset()` leaves it there, because the server's stays ahead too.
- Refresh tokens rotate. One used twice ends the session, as in the realm. **`renewals(person)` counts every refresh token that came in**, whatever it got for an answer. A test of a renewal counts them: the pages look the same with twenty renewals.
- `holdsRenewal()` holds the next refresh token until `release()`, and its `reached` resolves when it has come. `leavesAfterRenewal()` answers the next one, and then nothing listens at the back channel, so the keys can't be fetched.
- Failures: `refuseConnections()`, `hangs()`, which takes a request and never answers, `unavailable()` with `503`, and `answersLost()`, which does what the token endpoint is asked and closes the connection. `recovers()` ends them, on the same ports. `refusesRefresh()` and `refusesCodes()` answer `invalid_grant`, and `deniesSignIn()` sends the browser back with `access_denied`.

### Signing in

`tests/support/visitor.ts` has the people, and a browser for the server layer:

- `newPerson(api, name?)` makes somebody with an ID, a name and an address of their own, and prepares `GET /auth/me` and an empty portfolio for them, so every page can be opened. `null` is a person without a name. The test names them to Keycloak: `keycloak.signsIn(person)`.
- `new Visitor(server)` is a browser without JavaScript. It keeps cookies by host, and `open` and `follow` go one step at a time, so that a test can change something between two redirects. `signIn(path)` goes the whole way through Keycloak and ends at the path. `visits` is everything that it got. `new Visitor(server, agent)` keeps its connections, for a test that asks hundreds of times.

## Rules

- **Test first.** See the test fail for the reason you expect.
- **Find things as a person does**, by role and name: `getByRole("button", {name: …})`. A test ID is a last resort and needs a reason. The texts come from the catalog, `text("…")`, so a new wording breaks no test.
- **No waiting for time.** No `sleep`, no `waitForTimeout`. Wait for what is expected, or move the clock: Vitest's fake timers in unit tests, `page.clock` in the browser, short lifetimes at the stand-ins.
- **Each screen's test ends with the shared checks** of `tests/browser/screen.ts`: axe without a violation in light and in dark, at 1280 px and at 360 px without sideways scrolling, every action reached by keyboard, no violation of the content security policy, nothing on the browser's console. The walk with Tab reaches each visible action once, in the order of the page, and each shows its focus and isn't covered. Only the browser's own line about the status of an error page is let through.
- **Each screen with amounts** has a test with amounts hidden, which searches the page, its attributes and its title for the made-up amounts.
- **A refusal is tested with the real path** of the API's field, and the test looks for the reason beside that field.
- **Data is made up.** Institutions are named by a role and a letter, such as Bank A and Broker C. Real statements are never committed. `tests/fixtures/private/` is ignored by Git.
- **Retries are off.** A test that fails now and then has a cause (`debugging-issues`).

## End to end

`scripts/e2e` runs the whole system beside a stack that is already running, under other names, ports and a network of its own.

| Command | Does |
|---|---|
| `scripts/e2e up` | Fetches portled-api at the commit in `tests/e2e/portled-api.ref` into `.e2e/portled-api`, writes environments with random secrets, and starts both Compose projects, `portled-e2e` and `portled-ui-e2e`, each with an image that it builds. `--image <image>` runs portled-ui from an image that is there, and builds none. |
| `scripts/e2e test [args]` | Runs `playwright test` for `tests/e2e/`, with the arguments, such as `-g` and a part of a test's name |
| `scripts/e2e read` | Has portled-api's controlled extractor read every statement that waits, from step 4.1.1 on |
| `scripts/e2e down` | Stops both projects and removes their containers, their volumes and the networks that Compose made for them, and nothing else. The two names are written out in the script, and it takes no other. |

- **Ports** are 13000 (portled-ui), 18000 (portled-api), 18080 (Keycloak) and 13900 (object store), set by override files in `tests/e2e/`. The images have tags of their own, `portfolio-ledger:e2e` and `portled-ui:e2e`.
- **The network.** Both Compose files name the shared network `portled-link`, and two stacks on it would answer to the same names. So the override files rename it to `portled-e2e-link` for both projects, as portled-api's `docs/testing.md` describes for a throwaway stack. `up` reads the merged configuration of both projects first, and refuses to start if either still names `portled-link`. That is what makes it safe beside a stack of one's own.
- **Nothing of the shell reaches Compose** but what finds Docker. There a variable of the shell wins over an env file, so an exported `PORTLED_UI_PUBLIC_URL` or `COMPOSE_FILE` would change the stack. The repository's `.env` isn't read either.
- **The pinned commit** is one of portled-api's `main`. A step that waits for a step of portled-api moves it. It is the commit that `docs/contracts/portled-api-v1.json` was copied from, or a later one with the same contract.
- **`up` never deletes a directory.** It keeps `.e2e/portled-api` and moves it with `git fetch` and `git checkout`, and refuses if something was changed there. It fetches only a commit that isn't there yet.
- **A second `up`** builds and starts anew what has changed, and keeps the data and the secrets. After a `down` everything is new. It refuses if the stack belongs to another checkout: there is one for each PC.
- **Secrets** are in `.e2e/portled-api.env` and `.e2e/portled-ui.env`, which only the user can read and Git ignores. In CI the log masks them. The client's secret comes from Keycloak's admin API once Keycloak is healthy, and portled-ui starts after that.
- **The tests** have a configuration of their own, `tests/e2e/playwright.config.ts`, so `npm run test:browser` never runs them. They know the stack by `tests/e2e/stack.ts` alone, and nothing from the environment.
- **People** are made through Keycloak's admin API, each test with one of its own: `newPerson()` of `tests/e2e/keycloak.ts`. `signIn(page, person)` fills in Keycloak's own page. After it wait for what the person sees, and then for `untilHydrated(page)`.
- **`loadDemo(browser, person)`** of `tests/e2e/demo.ts` runs `scripts/load-demo.ts` for them ([the demo portfolio](operations.md#the-demo-portfolio)) and approves its device code in a browser context of its own. In the test's own context `portled-cli` would join the session, and signing out would ask a question.
- **Statements** are read by `tests/support/controlled-extractor portled-e2e` of the pinned portled-api. It takes only the made-up statements of `tests/fixtures/statements/` there, and calls no model.
  - `scripts/e2e read` passes on its exit status, and a test expects 0. 1 is an error, 2 a refusal before it began, and 3 means that a file had no recording and waits again.
  - It refuses the project `portled`, and a stack whose first administrator was replaced. So the tests never replace it.
  - It reads what is waiting for **all** people, so the tests that need it run one after the other, in a Playwright project with one worker.

  | Statement | Afterwards | Used by |
  |---|---|---|
  | `bank_a_deposit_gel.xlsx` | In review. Nothing needs a decision, if it was uploaded for a deposit in GEL opened on 2026-10-01, or once its account is named. | 4.1.1, 4.3, 4.4, 5.2 |
  | `ambiguous_currency.csv` | In review. Every item needs a decision. | 4.3.1 |
  | `bank_c_card_eur.pdf` | In review, with pages and boxes | 4.5 |
  | `password_protected.pdf` | Failed, `password_protected` | 4.1.1 |
- The CI job `image` runs the same script with the image that it has built, and prints the logs of both projects if anything fails. `scripts/checks` doesn't: a change to signing in, to the API client, to the image or to Compose runs it locally before it is published.

## Running

```bash
npm run test:unit               # seconds, no build
npm run build && npm run test:server
npm run build && npm run test:browser   # once before: npx playwright install chromium
npm run test:browser -- shipped # one file, or -g with a part of a test's name. In a checkout whose path has the word, add .spec
npm run dev                     # the server with Vite, with the variables below. `npm start` runs the build, and needs them too.
npm run specimen                # every component, to look at: http://127.0.0.1:3000/specimen
scripts/checks                  # everything but end to end
scripts/e2e up && scripts/e2e test; scripts/e2e down   # needs the packages and the browser, as above
docker compose --project-name portled-e2e logs api     # what a service wrote, or portled-ui-e2e and ui
```

**The development server** needs three variables, beside a portled-api with its Keycloak that runs on this PC:

```bash
export PORTLED_UI_API_URL=http://127.0.0.1:8000
export PORTLED_UI_OIDC__ISSUER=http://localhost:8080/realms/portled
export PORTLED_UI_OIDC__CLIENT_SECRET="$(cat "$SECRET_FILE")"
```

`$SECRET_FILE` is the file that portled-api's [operations.md](https://github.com/sokol88-dap/portled-api/blob/main/docs/operations.md#the-web-interfaces-client) writes. Without signing in any value will do for the secret.

After a failure in the browser, `npx playwright show-trace` opens the trace that Playwright kept. Traces hold made-up data only.

## Where each measure of the vision is tested

| Measure | Tests |
|---|---|
| A new person gets to a correct total without documentation | Browser: `first-day.spec.ts` (3.2.1). End to end: `first-day.spec.ts` (3.2.1, 5.2). |
| Any holding leads to its operations and the excerpt in two clicks. A total leads to its holdings, and so does a group. | Browser: `assets.spec.ts` for totals and groups (2.1), `why.spec.ts` for holdings (2.3). End to end: `why.spec.ts`, both (5.2). |
| Recording a statement never creates anything twice | Browser: `record-statement.spec.ts` (4.4). End to end: `record-statement.spec.ts` (4.4, 5.2). |
| No partial, old or unknown amount looks complete and current | Browser: `assets.spec.ts` (2.1), `account.spec.ts` (2.2), `rates.spec.ts` (2.4). End to end: `honest-numbers.spec.ts` (5.2). |
| Nobody reaches another person's data, and the browser never holds a token | Server: `signed-in-routes.test.ts`, `sign-in.test.ts` (1.2). Server: `browser-bundle.test.ts` (0.3). End to end: `isolation.spec.ts` (5.2). |
