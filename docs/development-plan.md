# Development plan

The ordered steps that build portled-ui. What it is for is in the [vision](vision.md), how it is built in [architecture.md](architecture.md), and how it is tested in [testing.md](testing.md). The order of work across services is in the [roadmap](https://github.com/sokol88-dap/portled-platform/blob/main/docs/system/roadmap.md).

- **Plan status:** not started.

## How to use this plan

- **One step is one pull request.** The steps are built in the order of their numbers. Each works on what the earlier ones left.
- **Every step follows the skills** on the `Skills:` line of its prompt in [build-prompts.md](build-prompts.md).
- **Waits for** names steps of other services that have to be merged first. Such a step begins by [copying the newer contract](architecture.md#the-contract).
- **Done when** always includes that `scripts/checks` passes, and names what else has to be true. A test file named there is new, or extended, in that step.
- A screen's test always ends with the [shared checks](testing.md#rules): axe, keyboard, 360 px, both colour schemes, the content security policy. The steps don't repeat it.
- **Tab** names a tab of `docs/mockups/screens.html`.
- A field of the API is named here only if it exists in portled-api today. For what is still to come, a step says what it needs, and the contract file has the name.
- A step that is merged is never renumbered or rewritten. What remains of it gets a new number, such as 4.2.1.

| Stage | What a person can do afterwards | Steps |
|---|---|---|
| 0. Foundation | Nothing yet. The rules, the checks, the server, its image and the basic components exist. | 0.1–0.5.1 |
| 1. Signing in | Sign in, sign out, and see a plain list of what they hold on a date | 1.1–1.3.1 |
| 2. Seeing and asking why | See every holding in groups with its value, follow each number to its operations and excerpts, and complete a partial total | 2.1–2.4.2 |
| 3. Recording by hand | Start from nothing, enter everything, and correct it | 3.1–3.7 |
| 4. Statements | Upload a statement, review it beside its source, and record it | 4.1–4.6 |
| 5. Release | Do all of it on a phone's width or with a keyboard, from a README that starts from nothing | 5.1–5.3 |
| 6. After the release | See which months of which account a statement confirms | 6.1 (deferred) |

## What this plan needs from portled-api

portled-api has a step for each of these. Its contract file has the names and shapes, and the [contracts](https://github.com/sokol88-dap/portled-platform/blob/main/docs/system/contracts.md#what-portled-ui-needs-from-the-public-api) say why each belongs there. **If the contract lacks something that a step here needs, the step stops and says so.** It is never worked around.

| Step here | Step there | What for |
|---|---|---|
| 1.1 | 5.1, 5.1.1 | The contract as a file, and in it the reason codes as lists: of an error, of a field, of a failed import, of an item's issue |
| 1.2 | 5.2 | The client `portled-ui` in Keycloak |
| 2.1 | 5.3 | Each holding with all that is known of it, its value, its group, its latest statement and the difference, from the reading of the totals |
| 2.1 | 5.5 | Currencies with names and minor units, and countries with names |
| 2.2, 2.3, 4.1 | 5.4 | Operations and imports with the newest first, and an account's operations with the voided ones |
| 2.4.1, 2.4.2, 3.2 to 3.5.1 | 5.5.1 | A rate, a balance, an exchange, income with its parts, a fee and a tax in a currency that the person has never used |
| 2.3, 3.3.1, 3.7 | 5.5.2 | The facts of the current revision in the form that `replace` takes, and for a voided operation those it stated last |
| 4.1, 4.2 | 5.6 | An import's counts, accounts and period, whether an item is clear, and the items that need a decision alone |
| 4.2, 4.3, 4.4 | 5.6.1 | One item by its ID, a list that starts after a place in the document, and the record that an item became |
| 4.1.1 | 5.7 | The controlled extractor for the end-to-end tests |

---

## Stage 0 — Foundation

### 0.1 Agent skills, and the checks that guard them
**Goal.** Every tool and every kind of agent works by the same skills, and a check proves that the skills are whole and true. This is the first step, so it also makes the repository one that the factory can work in.

The skills are complete already: they came with the design. This step proves them and guards them. There is no application code and no package yet. Everything runs on Node.js 26 with its standard library alone.

**Build.**
- `.node-version` with the current release of Node.js 26, which CI installs.
- `scripts/check-skills.ts`, run as `node scripts/check-skills.ts`. It reads the repository, prints each problem with its file, and exits with 1 if there is one. It checks:
  1. **Frontmatter:** only `name` and `description`, each on one line. The name equals the folder and has only lowercase letters, digits and hyphens. The description has at most 1,024 characters.
  2. **Links for Claude Code:** `.claude/skills/<name>` is a link to `../../.agents/skills/<name>` for each skill. No link without a skill.
  3. **Tables:** each skill stands in the skills table and in "Which work follows which skills" of `AGENTS.md`. Both name only skills that exist, and each kind of work has one.
  4. **Relative links** in a skill lead to a file, and an anchor to a heading in it.
  5. **Names in backticks and in `bash` blocks of a skill:** each `npm run <script>` is in `package.json`, and each path that starts with a file or directory of this repository exists. A path with a placeholder such as `<name>` or `NNNN` is left out.
  6. **`NOT_YET_BUILT`**, a list in the script: names of rule 5 that a later step builds, each with that step. An entry fails if its name exists by now, if no skill uses it, or if its step isn't in this plan.
  7. **Prompts:** each step's prompt in `docs/build-prompts.md` has a line that starts with `Skills:` after its `Read:` line and names at least one skill. Each skill it names exists.
- The first entries of `NOT_YET_BUILT`. Compare them with the skills, which decide:

  | Step | Names |
  |---|---|
  | 0.2 | `npm run format`, `lint`, `typecheck`, `unused`, `test:unit` and `build`; `tests/unit/`, `app/routes.ts` |
  | 0.3 | `app/.server/`, `tests/server/`, `tests/server/browser-bundle.test.ts` |
  | 0.5 | `app/text/en.ts`, `app/dates/` |
  | 0.5.1 | `app/components/`, `app/styles/tokens.css`, `tests/browser/` |

- `scripts/checks`, an executable that stops at the first failure: the tests of the skills check, the skills check, then `actionlint` from its image, pinned by digest. It runs from the repository's root wherever it is called.
- `.githooks/pre-commit`, an executable: the same without `actionlint`, because it must not need Docker.
- `.github/workflows/ci.yml`, named `CI`, on `push` and `pull_request` for all branches, with `permissions: contents: read` and one job, `checks`, that installs Node.js from `.node-version` and runs `scripts/checks`. Actions are pinned by commit SHA. The runner is a fixed version, and `.github/actionlint.yaml` names it if `actionlint` doesn't know it.
- `.gemini/settings.json`, which only sets `context.fileName` to `["AGENTS.md"]`. No other tool of the table in `AGENTS.md` needs a pointer file. If its vendor's documentation says otherwise by now, add the pointer, never a copy.
- **The proof.** Start Claude Code and Codex in the repository and have each list the project's skills. Put versions, commands and output into the pull request, and set their column "Shown by" in `AGENTS.md` to "Proven" with version and date. The other tools stay "Documentation": read each page again and correct the row if it changed. A tool whose vendor no longer documents a way is taken out, with a sentence that says so.
- Read all twelve skills against the documents. Correct what contradicts them.

**Files.** `scripts/check-skills.ts`, `scripts/checks`, `tests/skills/check-skills.test.ts`, `.githooks/pre-commit`, `.github/workflows/ci.yml`, `.github/actionlint.yaml`, `.node-version`, `.gemini/settings.json`, `AGENTS.md`

**Tests to write first.** `tests/skills/check-skills.test.ts`, with Node.js's own test runner. For each rule one broken example, made in a temporary directory, that the check must name, and one whole example that passes. Rule 6 has three broken ones: the name exists, no skill uses it, the step isn't in the plan.

**Done when.**
- `node --test tests/skills/*.test.ts` passes with a broken example for each of the seven rules.
- `node scripts/check-skills.ts` passes on the repository.
- `scripts/checks` and `.githooks/pre-commit` exit with 0 in a fresh clone that has only Node.js 26, Git and Docker.
- The workflow `CI` is green for `push` and for `pull_request`.
- The pull request shows the skills as Claude Code and Codex list them, all twelve in both.

### 0.2 Project skeleton and tooling
**Goal.** A page that the server renders and the browser hydrates, and a toolchain that checks every file.

**Build.**
- `package.json`, `package-lock.json` and `.npmrc` as [ADR-0001](decisions/0001-npm-exact-versions-no-install-scripts.md) says, and `.gitignore` (`node_modules/`, `build/`, `build-specimen/`, `.react-router/`, `.env`, `.e2e/`, `public/pdfjs/`, `test-results/`, `playwright-report/`, `tests/fixtures/private/`, `.DS_Store`).
- TypeScript, ESLint, Prettier and knip as [ADR-0003](decisions/0003-typescript-eslint-prettier-and-knip.md) says. Its rule against text in JSX waits for the catalog in step 0.5.
- React Router in framework mode with server rendering, `app/routes.ts`, `app/root.tsx`, our own `app/entry.server.tsx` and `app/entry.client.tsx`, and one page with the name Portled.
- `server.ts` and `server/app.ts` as [ADR-0006](decisions/0006-express-entry-point.md) says, without the gate yet. `build.assetsInlineLimit` is `0`.
- The scripts `dev`, `build`, `start`, `format`, `format:check`, `lint`, `typecheck`, `unused` and `test:unit`.
- `tests/unit/architecture.test.ts`: the rules of [source layout](architecture.md#source-layout), checked on import statements. It proves itself on broken modules that it writes into a temporary directory.
- `scripts/checks`, the hook and the workflow get these checks, before and after what 0.1 put there, in the order of the table in `AGENTS.md`. CI also runs `npm audit --omit=dev --audit-level=high` and `npm audit signatures`, and keeps npm's cache.
- The entries of 0.2 leave `NOT_YET_BUILT`. Run each command they name.

**Files.** `package.json`, `.npmrc`, `.gitignore`, `tsconfig.json`, `eslint.config.js`, `prettier.config.js`, `knip.json`, `vite.config.ts`, `vitest.config.ts`, `react-router.config.ts`, `server.ts`, `server/app.ts`, `app/*`, `tests/unit/architecture.test.ts`

**Tests to write first.** `architecture.test.ts` fails on a component that imports from `app/.server/`, on `undici` outside the API client, and on `openid-client` outside the identity code. A second test runs ESLint on short examples and expects each rule of ADR-0003 to speak: `Number(amount)`, `new Date("2026-10-31")`, a `style` prop, `console.log`.

**Done when.**
- In a fresh clone `scripts/checks` passes, with `ignore-scripts=true` in force and no exception to it.
- `npm run build && npm start` serves a page at `http://127.0.0.1:3000` whose HTML contains the heading without JavaScript.
- No entry of `NOT_YET_BUILT` names 0.2.

### 0.3 Configuration, logs, readiness and the gate
**Goal.** Every request, whatever its path, passes one gate: request ID, headers, `Host` and `Origin`. The process starts only with a configuration that is safe, and its logs can't leak.

**Build.**
- `app/.server/config.ts` with the variables of [Configuration](architecture.md#configuration) that this step uses, and the rules of [Loopback only](architecture.md#loopback-only).
- `app/.server/log.ts` with the events `http.request` and `error.unhandled`, and `handleError` and `onError` in `entry.server.tsx`, so that React and React Router log nothing of their own.
- [The gate](architecture.md#the-gate) in `server/app.ts`, from the parts in `app/.server/http/`, with the [response headers](architecture.md#response-headers) and a nonce for each response, given to React Router through the context. `form-action` is `'self'` for now. Step 1.2 adds the issuer.
- The [policy of the development server](architecture.md#response-headers), chosen while building.
- `GET /health/ready`. A stop on `SIGTERM` that lets requests finish.
- The server layer: a Vitest project that starts the built server as a process on a free port, and a client over `node:http` that can send any `Host` and `Origin`.
- `tests/server/browser-bundle.test.ts`, which searches the built browser files for what must not be there ([source layout](architecture.md#source-layout)).

**Files.** `app/.server/config.ts`, `app/.server/log.ts`, `app/.server/http/*`, `app/context.ts`, `server/app.ts`, `server.ts`, `app/entry.server.tsx`, `tests/server/*`, `tests/support/server.ts`

**Tests to write first.**
- `config.test.ts` (unit): each variable that this step reads, missing, empty and wrong; a public URL with another host, or with `https`, stops the start; no message quotes a value. Each later step tests the variables it adds.
- `gate.test.ts` (server): for a page, an asset, an unknown path, a `.data` path and a resource path each: the headers are there; a foreign `Host` gets `400`; a `POST` without `Origin`, with `null`, with another port and with another host gets `403`; the right one passes the gate, which here means `405`, because no route has an action yet.
- `policy.test.ts` (unit and server): the two policies differ in `style-src` and `connect-src` alone; the built server doesn't contain `unsafe-inline`, and started with `NODE_ENV=development` it still sends the strict policy.
- `logs.test.ts`: a request with a query and a cookie leaves neither in the output (server). `handleError` and `onError`, given an error whose message holds an amount, log its class and its stack without the message (unit), because no route of the shipped server fails on purpose.

**Done when.** Those tests pass, `npm run test:server` is part of `scripts/checks`, `npm run dev` shows a changed text without a reload and without a violation in the console, and no entry of `NOT_YET_BUILT` names 0.3.

### 0.4 Image, Compose project and the CI job image
**Goal.** `docker compose up` starts the interface beside portled-api's stack.

**Build.**
- `deploy/docker/Dockerfile` in stages, on the official Node.js image of `.node-version`, by digest: install, build, then a runtime with production dependencies, the build and `server.ts`. User 10001. `PORTLED_UI_LISTEN__HOST=0.0.0.0`. An ignore file beside it that lets in only what is copied.
- `deploy/docker/healthcheck.ts`, which asks `/health/ready` at `127.0.0.1` and `PORTLED_UI_LISTEN__PORT`, with the public URL's host as `Host`.
- `deploy/docker/compose.yaml`: project `portled-ui`, one service, port `127.0.0.1:3000:3000`, the external network `portled-link`, a read-only root filesystem, no capabilities, `no-new-privileges`, restart unless stopped, the health check. `.env.example` with `COMPOSE_FILE`.
- The job `image` in CI, after `checks`: build once, make the network, start Compose with that image, wait for healthy, check the user and that the filesystem can't be written, scan with Trivy (fail on a critical finding that has a fix), and write commit and image ID into the job summary. `hadolint` joins `scripts/checks`.
- `docs/operations.md`: starting, stopping, upgrading and reading the logs. Later steps add to it.

**Files.** `deploy/docker/*`, `.env.example`, `.github/workflows/ci.yml`, `scripts/checks`, `docs/operations.md`

**Tests to write first.** `healthcheck.test.ts` (server): it passes with a public URL whose port isn't the one that the server listens on, and fails while nothing listens.

**Done when.**
- `docker network create portled-link || true`, `cp .env.example .env`, `docker compose up --build --detach --wait` ends with a healthy container, and `curl -fsS http://127.0.0.1:3000/health/ready` answers `{"status":"ready"}`.
- The jobs `checks` and `image` are green for `push` and `pull_request`.

### 0.5 The text catalog, amounts and dates
**Goal.** Text, amounts and dates have one place each, and can't be done wrong by accident.

**Build.**
- `app/text/en.ts`, one flat object of keys, and `text(key, values)`, whose types know the keys and the placeholders of each. `<Text>` for a sentence with components in it. Counts with `.one` and `.other`.
- The linter's rule against text in JSX, and the texts of 0.2 moved into the catalog.
- `app/amounts/` and `app/dates/` as [Amounts and dates](architecture.md#amounts-and-dates) and [ADR-0005](decisions/0005-amounts-and-dates-are-strings.md) say: `format`, `isZero`, `isNegative`, `same`, `parseTyped`, `formatDate`, `isCalendarDate`, `daysBetween`, `dayBefore` and `todayInUtc`. **`format` takes the minor units of the currency, or none if they aren't known.** Without them it shows every digit that isn't zero, and pads nothing. Nothing here knows how many a currency has: the API's list says it, from step 2.1 on.
- What nothing in the application uses yet is used by its tests, and knip knows these entry points.

**Files.** `app/text/*`, `app/amounts/amount.ts`, `app/dates/business-date.ts`, `eslint.config.js`, `tests/unit/*`

**Tests to write first.** Unit:
- `amount.test.ts`: `"700.000000000000000000"` with 2 minor units is `700.00`; `"0.100000000000000001"` keeps every digit; `"-2000"` has a true minus sign; 38 digits stay exact; `"-0.00"` is zero; with 0 and with 3 minor units; without any, `"700.000000000000000000"` is `700` and `"0.50"` is `0.5`. Typed: `1300.5`, `1 300.50` and `1,300.50` are taken, `1,300`, `1.300,50`, `1e5`, `+5` and `٣` are refused, each with its own reason.
- `business-date.test.ts`: 29 February, `2026-02-30` refused, 49 days between 12 September and 31 October, the day before 1 March. The whole file runs under `TZ=Pacific/Kiritimati` and `TZ=America/Los_Angeles` too.
- `text.test.ts`: no key without use, no placeholder left unfilled.

**Done when.** Those tests pass, a word written into JSX fails `npm run lint`, and no entry of `NOT_YET_BUILT` names 0.5.

### 0.5.1 Basic components, and colours for light and dark
**Goal.** The parts of which every screen is made, quiet and dense, usable by everyone, and seen in one place.

**Tab.** All, for the look.

**Build.**
- `app/styles/tokens.css` with `light-dark()`, and `base.css`. [ADR-0004](decisions/0004-native-elements-and-css-modules.md) has the approach. Contrast of at least 4.5 to 1 for text in both schemes.
- `app/components/`: `Button`, `LinkButton`, `Field` with label, hint and refusal, `TextField`, `SelectField`, `DateField`, `AmountField`, `Choice` for radio buttons as segments, `Message` for notes and errors, `Dialog`, `Table`, `Amount`, `BusinessDate`, `Timestamp`, `DocumentText`, `Page` with its `<h1>`.
- `AmountsHidden`, a context that `Amount` and `DocumentText` obey ([hidden amounts](architecture.md#hidden-amounts)). The button and the cookie come in step 1.3.
- Error pages in `root.tsx`: `404`, and a general one with the time.
- **A specimen**, `app/routes/specimen.tsx`: every component in every state. `app/routes.ts` has it only when `SPECIMEN=1` is set for the build, which then goes to `build-specimen/`. `npm run specimen` starts it for a person to look at. The build that ships doesn't contain it.
- The browser layer: Playwright with Chromium, installed as a named step in `scripts/checks` and CI, a fixture that starts the server, and `checkScreen(page)` in `tests/browser/screen.ts` with the [shared checks](testing.md#rules).

**Files.** `app/styles/*`, `app/components/*`, `app/root.tsx`, `app/routes/specimen.tsx`, `playwright.config.ts`, `tests/browser/*`, `scripts/checks`, `.github/workflows/ci.yml`

**Tests to write first.** `specimen.spec.ts`: `checkScreen` on the specimen; a refused field is announced with its reason; a dialog keeps the focus and gives it back; with amounts hidden no made-up amount is in the page, its attributes or its title. `shipped-build.test.ts` (server): `/specimen` gets `404`, and its error page passes the policy.

**Done when.**
- `npm run test:browser` passes and is part of `scripts/checks`.
- **`NOT_YET_BUILT` is empty**, and `node scripts/check-skills.ts` passes.
- What 0.2 to 0.5.1 taught is in the skills. The pull request lists each change to a skill since 0.1.

---

## Stage 1 — Signing in

### 1.1 Types from the contract, and the stand-in for portled-api
**Goal.** The interface knows the API by its contract: checked types, a text for each reason code, and a stand-in that can't lie about the shape of an answer.

**Waits for.** `portled-api 5.1.1`

**Build.**
- `docs/contracts/portled-api-v1.json`, copied from portled-api's `main`, and `docs/contracts/README.md` with its commit and version ([the contract](architecture.md#the-contract)).
- `scripts/generate-api-types.ts` and `app/contract/api.ts` as [ADR-0002](decisions/0002-types-from-the-contract-by-our-own-script.md) says, with the scripts `contract:generate` and `contract:check`. The second joins `scripts/checks`.
- `app/text/codes.ts`: `reasonText`, `failureText` and `issueText`, with a general sentence for a code that has no entry, and entries for every code that the contract lists. Codes that only `/internal/v1` gives are left out.
- `StandInApi` in `tests/support/` as [testing.md](testing.md#portled-api) says, with Ajv in its 2020-12 form. The made-up portfolio joins with step 1.3, its first user.

**Files.** `docs/contracts/*`, `scripts/generate-api-types.ts`, `app/contract/api.ts`, `app/text/codes.ts`, `app/text/en.ts`, `tests/support/stand-in-api.ts`

**Tests to write first.**
- `generate-api-types.test.ts` (unit): small contracts for each construct; an unknown keyword stops with its place; a decimal, a date and a moment get their own types; an enumeration is open in an answer and closed in a request, and one that is in both gets two types.
- `reason-codes.test.ts` (unit): every code of the contract has an entry, and an entry without a code fails too.
- `stand-in-api.test.ts` (unit): it refuses an unknown query parameter, a number for an amount and an unprepared call, and fails on an answer that breaks the contract.

**Done when.** Those tests pass, `npm run contract:check` passes, and it fails after a change by hand to `app/contract/api.ts`.

### 1.1.1 The API client
**Goal.** One way to call portled-api, which knows how long to wait, what may be repeated, and what it means when no answer comes.

**Build.**
- `app/.server/api/` with the transport over `undici`: the kinds `read` and `change` with the [time limits](architecture.md#calls-to-portled-api), one repeat of a read after a failed connection, and the results `ApiRefused`, `ApiUnreachable`, `OutcomeUnknown` and `SessionEnded`.
- A `TokenSource` that the client asks for a token, and asks again once after a `401`. Tests give a fixed one. The session implements it in steps 1.2 and 1.2.1.
- `me()`, the first call. Each later step adds the calls it uses.
- `PORTLED_UI_API_URL`, in the configuration, Compose and `.env.example`. The event `api.request`.

**Files.** `app/.server/api/client.ts`, `app/.server/api/results.ts`, `app/.server/api/identity.ts`, `app/.server/config.ts`, `app/.server/log.ts`, `deploy/docker/compose.yaml`, `.env.example`, `tests/server/api-client.test.ts`

**Tests to write first.** `api-client.test.ts`, against the stand-in:
- A read is asked twice when the connection is refused, and once when the answer is late. A change is asked once, always.
- **One table for both kinds:** nothing listening, a connection closed after the request, a time limit, `500` as the API sends it while PostgreSQL is down, `502`, `504`, and `503` without a reason. For a read each is `ApiUnreachable`. For a change the first is `ApiUnreachable` and all others are `OutcomeUnknown`. `503` with a reason is `ApiRefused` for both. It carries `Retry-After` if the API sent it, as it does for `identity_provider_unavailable` and not for `object_store_unavailable`.
- `PORTLED_UI_API_URL` missing, with `https`, and with a dot in its name stops the start.
- A `401` is followed by one new token and one repeat. A second gives `SessionEnded`.
- The error envelope arrives whole: fields, `shortfall`, `current_revision`, `item_ids`, `operation_ids`, `asset_id`. An envelope that isn't JSON is a general refusal.
- The log has the route as the contract writes it, and no ID of a query, no body and no token.
- Time limits are shortened for the test through the client's constructor, never by waiting.

**Done when.** `npm run test:server -- api-client` passes.

### 1.2 Signing in and signing out
**Goal.** A person signs in through Keycloak and out again. The browser holds one cookie and no token.

**Waits for.** `portled-api 5.2`

**Build.**
- `app/.server/identity/`: Keycloak at [two addresses](architecture.md#two-addresses-of-keycloak), the sign-ins under way, the session store and the [cookies](architecture.md#cookies).
- The routes `/auth/sign-in`, `/auth/callback`, `/auth/sign-out` (a `POST`) and `/signed-out`, as [Signing in](architecture.md#signing-in) and [Ending](architecture.md#ending) say, also while Keycloak is down, and `safeReturnTo`. The session gives the API client its token. Until step 1.2.1 nothing renews one, so a session ends with its access token, and the next request goes through Keycloak.
- **What signing out does to drafts**, in `app/forms/drafts.ts`: the name under which drafts are kept, removing all of them when the button is pressed, the message to the other tabs, and the time of signing out in `localStorage`. There is no form yet, so the test puts drafts there. Step 2.4.1 builds `useDraft` on it.
- `app/routes/signed-in.tsx` with its middleware and loader, `callerContext`, and under it one page that greets the person by name and has the button to sign out. Step 1.3 replaces the greeting.
- The error page of the layout: the ledger can't be reached, with Try again. Pages for missing access (`access_denied`, `account_disabled`), for "Signing in isn't possible now", and for a ledger that doesn't accept the sign-in.
- The variables `PORTLED_UI_OIDC__*`, and the issuer's origin in `form-action`. In `docs/operations.md`: copying the client's secret from Keycloak into `.env`, and what to do if the realm is older than the client.
- `StandInKeycloak` in `tests/support/` as [testing.md](testing.md#keycloak) says, and a helper that signs a new person in for all later tests.

**Files.** `app/.server/identity/*`, `app/routes/auth.*.tsx`, `app/routes/signed-out.tsx`, `app/routes/signed-in.tsx`, `app/routes.ts`, `app/forms/drafts.ts`, `app/forms/sign-out-button.tsx`, `app/.server/config.ts`, `deploy/docker/compose.yaml`, `.env.example`, `docs/operations.md`, `tests/support/stand-in-keycloak.ts`, `tests/server/sign-in.test.ts`, `tests/server/signed-in-routes.test.ts`, `tests/browser/sign-in.spec.ts`

**Tests to write first.**
- `sign-in.test.ts`: the whole way, with PKCE, state and nonce; a wrong state, a foreign browser's callback and an expired sign-in are refused; a callback after a restart starts over once; two tabs at once; each bad `return_to` (`//elsewhere.example`, `/\elsewhere.example`, `https:…`, an encoded one) becomes `/`; a discovery document with another issuer is refused; an ID token that is signed with a key Keycloak doesn't publish is refused, and no session is made; signing out revokes the refresh token at the back channel, although the discovery document names the public address; signing out while Keycloak is down ends the session and leads to `/signed-out` with its explanation, within three seconds; **Keycloak goes away after a sign-in that worked, and the next one shows our page and no redirect**; `PORTLED_UI_OIDC__*` missing and wrong; `401` from the API after a fresh sign-in shows a page and doesn't go round.
- The response, headers and HTML of every page of a signed-in person contain no token and no address of portled-api.
- `signed-in-routes.test.ts`: walks `app/routes.ts`. Every route but the named four sends a browser without a session to sign in, for a page, for a `.data` request, and for a `POST`, whether the route has an action or not. With a session a `POST` without an action gets `405`, and nothing about a person.
- `sign-in.spec.ts`: signing out in Chromium passes the content security policy and ends at `/signed-out` without a question, and the next sign-in asks for the password. If another application shares the session, Keycloak asks. Left unanswered, the session here and the drafts are gone all the same. A second tab loses its draft too and shows `/signed-out`. The time of signing out is in `localStorage`, and nothing else is.

**Done when.** Those tests pass, and by hand, with portled-api's stack running: signing in at `http://127.0.0.1:3000` shows the person's name, and signing out leads back to `/signed-out`.

### 1.2.1 Renewing a session, and what ends it
**Goal.** A person works for hours without noticing the five minutes of a token, and nobody is signed out by an accident of timing.

**Build.** [Renewing](architecture.md#renewing) as its table says: one renewal at a time, the outcomes, the wait of five seconds after a failed connection, the end of a session and the sweep. **Signing out waits for a renewal that is under way** and revokes the new refresh token, within its two seconds ([Ending](architecture.md#ending)). The events `session.started`, `session.renewed` and `session.ended`.

**Files.** `app/.server/identity/sessions.ts`, `app/.server/identity/renewal.ts`, `app/.server/log.ts`, `tests/server/renewal.test.ts`, `tests/unit/renewal.test.ts`

**Tests to write first.**
- `renewal.test.ts` (server): twenty requests at once with an expired token cause one renewal and succeed; the answer to a renewal is lost, and the refresh token is never sent again while the access token still works; Keycloak refuses, and the next request goes to sign in; Keycloak can't be reached, and the session works on, and is renewed once it is back; the API refuses a token with ten minutes left, and the request succeeds after one renewal; signing out while a renewal is under way revokes the refresh token that the renewal brought, and no session is left.
- `renewal.test.ts` (unit), with a clock: 60 seconds before the end, the end of the refresh token, the sweep.

**Done when.** Those tests pass, and those that race, the twenty requests, the lost answer and signing out, are written with Vitest's option `repeats: 50` and pass every time.

### 1.3 The frame, and a plain list of holdings
**Goal.** The first useful screen: what a person holds on a date they choose. The date, the currency and the button that hides amounts are there to stay.

**Tab.** Assets (the bar at the top), Phone.

**Build.**
- The frame: navigation, date, currency, "Hide amounts", the person's name and signing out. On a phone the navigation lies at the bottom, one thing at a time. It lists only screens that exist.
- [The chosen date and currency](architecture.md#the-chosen-date-and-currency) in the address, `ViewLink` and `viewPath`, and [today](architecture.md#today) for a person whose day has already changed. The currency is chosen from the person's own, by code, and step 2.1 adds the others with their names.
- `POST /preferences/amounts` with the cookie, and `AmountsHidden` filled from it in the first rendering.
- The home page: a list of `GET /positions` with the names from accounts, institutions and assets. Quantity, unit, what is blocked, restricted or on its way, and how well it is known, `<HowKnown>`, from `history_status` and `observation`. No value yet, and the page says so. Minor units aren't known yet, so amounts are shown without padding, `700 GEL`.
- An empty portfolio says that nothing is recorded yet.
- `portfolio()` in `tests/support/`, the [made-up portfolio](testing.md#portled-api) that all later tests start from.

**Files.** `app/routes/signed-in.tsx`, `app/routes/home.tsx`, `app/routes/preferences.amounts.tsx`, `app/view/*`, `app/components/frame.tsx`, `app/components/how-known.tsx`, `app/.server/api/portfolio.ts`, `app/.server/api/catalog.ts`, `app/.server/screens/assets.ts`, `app/.server/screens/frame.ts`, `tests/support/portfolio.ts`, `tests/browser/home.spec.ts`, `tests/browser/frame.spec.ts`, `tests/server/amounts.test.ts`, `tests/unit/view.test.ts`

**Tests to write first.** `frame.spec.ts`: date and currency survive a link, a reload and the back button; `on=2026-02-30` is refused beside the control and shows no amount; with the browser in `Asia/Tokyo` at 02:00 the hint offers the local day; hidden amounts are absent from the HTML that the server sends, before any script runs. `home.spec.ts`: each state of `<HowKnown>`, `null` as words, a transfer on its way, the API unreachable and back again.

**Done when.** Those tests pass.

### 1.3.1 End to end on the real system, and a portfolio to look at
**Goal.** The thinnest path through the whole system is proven in CI: a browser, this image, the real Keycloak and the real portled-api.

**Build.**
- `scripts/e2e` with `up`, `test` and `down`, the override files and the pinned commit, as [End to end](testing.md#end-to-end) says. It never deletes a directory: it fetches the pinned commit into the one it has.
- `scripts/load-demo.ts`, which loads the made-up portfolio of the approved screens through the API, for a person who signs in through the device grant of `portled-cli`: it prints the address to open. Approving it joins `portled-cli` to the Keycloak session of that browser, and Keycloak then asks when someone signs out there. `docs/operations.md` says so. It keeps the token in memory, sends an `Idempotency-Key` with each operation, and refuses if the person has accounts already. Institutions, accounts, deposit terms, opening balances, operations, statement balances and quotes, with one Canadian account that has no rate.
- The end-to-end layer with helpers that make a person through Keycloak's admin API and sign them in on Keycloak's own page.
- The CI job `image` builds the image once and runs `scripts/e2e` with it in place of the bare start of step 0.4. On a failure it prints both projects' logs.

**Files.** `scripts/e2e`, `scripts/load-demo.ts`, `tests/e2e/*`, `.github/workflows/ci.yml`, `docs/operations.md`

**Tests to write first.** `tests/e2e/first-path.spec.ts`: load the demo portfolio, with its device code approved in a browser context of its own, sign in, choose 31 October 2026, and see 700 GEL in Bank A's current account. Sign out without being asked anything, and see that the old cookie opens nothing and that signing in asks for the password again.

**Done when.** `scripts/e2e up && scripts/e2e test` passes locally beside a running stack, and the job `image` is green.

---

## Stage 2 — Seeing and asking why

### 2.1 The assets screen
**Goal.** Everything a person owns on a date, in groups, each holding in its own units and in the display currency, with a total that never claims more than it knows.

**Waits for.** `portled-api 5.3`, `portled-api 5.5`

**Tab.** Assets (left side), Phone (first).

**Build.**
- The home page becomes the assets screen: the total, what of it is available, the grouping by country, institution, kind or currency in the address, the groups with their totals, and each holding with quantity, value, availability and how well it is known.
- **Totals, groups and holdings come from one answer**, `GET /portfolio/summary` with `holdings=true` and the chosen grouping. Each holding has all that `GET /positions` says of it, `value`, `available_value`, `reason` and `group_key`, and its latest statement on or before the date with the difference that the API found. This screen asks neither for the positions nor for the balances.
- **"Locked until"** is about the chosen date. `GET /accounts` gives the terms of today, so the terms of each term deposit that is listed come from `GET /accounts/{id}` with `as_of`.
- **The API's lists of currencies and countries**, in one module of the server that [keeps them for a day](architecture.md#components). Names of countries and currencies and all minor units come from there. The currency at the top now offers every one, the person's own first. Every `<Amount>` in a currency gets its minor units, also on the pages that exist already, so 700 GEL becomes 700.00 GEL. A currency whose minor units are `null`, such as gold, stays without padding.
- **How well it is known**, from the holding's statement and its difference: "Matches 31 Oct statement", or "31 Oct statement says 5.00". Without one, "only calculated". An unanchored history says that the starting balance isn't known.
- **The total** says beside itself: partial, with the number of holdings that have no value; that some starting balances aren't known; and the date of the oldest quote used, if it isn't the chosen day's.
- **The total and each group lead to their holdings**: the total to the list, a group to its rows, which a click opens and closes. The address knows which are open.
- What keeps the total partial, as a list with the reason for each holding. Step 2.4 turns it into links.
- Values are rounded one by one, and so is the total. A note says that they may not add up to the last digit ([amounts](architecture.md#amounts-and-dates)).
- Groups and holdings are in the order of their names, and the group without a key comes last under a name of its own, such as "On the way" or "No country".
- **Holdings of nothing** are in the list for ever. They are folded away under "Show empty ones", except where the statement says something else than zero. Their `group_key` may be missing from `groups`, because the API counts nothing there: such a group is shown without a total.
- An unknown value or total is words, never zero.

**Files.** `app/routes/home.tsx`, `app/.server/screens/assets.ts`, `app/.server/api/portfolio.ts`, `app/.server/api/catalog.ts`, `app/.server/api/reference.ts`, `app/components/how-known.tsx`, `app/components/amount.tsx`, `app/components/frame.tsx`, `tests/browser/assets.spec.ts`, `tests/unit/reference-lists.test.ts`, `tests/e2e/first-path.spec.ts`

**Tests to write first.** `assets.spec.ts` with the portfolio of the approved screens: all four groupings; the partial total and its reason; a quote that is 49 days old; an old pension statement; a statement that differs; a holding without a starting balance; a blocked share; units on their way; three values that add up to a cent less than the total; a holding of nothing with a group of its own, and one that a statement contradicts; a currency with 0, with 3 and with no stated minor units; a deposit that is locked on the chosen date and wasn't before; the total and a group lead to their holdings; no portfolio at all. The stand-in got no call for the balances or the positions. `reference-lists.test.ts` (unit), with a clock and a source that counts: ten questions at once ask the API once; after a day it is asked again; a failed answer isn't kept.

**Done when.** `npm run test:browser -- assets` and `npm run test:unit -- reference-lists` pass, the end-to-end test of 1.3.1 now finds 700.00 GEL, the total and its partial mark, and no source file names `Intl.DisplayNames` or `Intl.NumberFormat`.

### 2.2 The account page
**Goal.** One account: what it holds, where a statement and the ledger disagree and by how much, and what happened in it.

**Waits for.** `portled-api 5.4`

**Tab.** Account (left side).

**Build.**
- `/accounts/:accountId` with its institution, kind, and the status and deposit terms on the chosen date.
- For each asset: what the ledger holds on the date, the latest statement on or before it, and the difference. One line is one holding of the summary, as on the assets screen, from the answer for the same date and currency. **The difference is shown with the calculated and the stated amount of the statement's own day**, which the API reconciled, and with that day. Where the days differ, the row shows both.
- A sentence for a difference: which way it goes, and that something between two statements isn't recorded or a statement was typed in wrong.
- An account in snapshot mode shows its observation, its day and its source, and no difference. Its operations are listed as a record that doesn't change the balance.
- The operations of the account, newest first, a page at a time, each with its date, what it is in words, and the legs at this account. **The voided ones are there too, marked as such.** The API leaves them out of an account's list unless it is asked for them.
- **The active opening balances stand among the operations**, from `GET /balance-snapshots`, each above the operations of its day, because it is the balance at the day's end. They come from another answer, which is [allowed here](architecture.md#what-a-page-may-ask-for). **A page shows each opening whose day is on or after the day of its own last operation, and before the day of the last operation of the previous page.** The first page has no upper limit and the last page no lower one, so an opening that is newer than every operation stands at the top of the first page, and one that is older at the bottom of the last. Without any operation all of them stand on the one page. The link to the next page carries the day of the last operation beside the cursor, so a page can be opened by itself.
- A list of the accounts, open and closed.

**Files.** `app/routes/accounts.tsx`, `app/routes/account.tsx`, `app/.server/screens/account.ts`, `app/.server/api/ledger.ts`, `app/components/operation-row.tsx`, `app/text/en.ts`, `tests/browser/account.spec.ts`, `tests/unit/opening-pages.test.ts`

**Tests to write first.** `account.spec.ts`: matched, differing and unknown; a statement older than the date; snapshot mode; a closed account; a deposit with terms; each of the twelve types in words; a voided operation, with its type and its day; the next page; openings newer than all operations, older than all, between two pages, and on a day whose operations lie on two pages: each stands once. The rule itself has a unit test, `opening-pages.test.ts`.

**Done when.** `npm run test:browser -- account` and `npm run test:unit -- opening-pages` pass.

### 2.3 Why this number: operations, revisions and evidence
**Goal.** From the amount of any holding to the operations behind it, and to the words of the statement, in two clicks.

**Waits for.** `portled-api 5.5.2`

**Tab.** Assets (right side), Account (right side), Phone (second).

**Build.**
- **First click:** `/why/:accountId/:assetId`, beside the list where there is room and in its place on a phone. "Why 2,020.00 GEL?", then the operations with a leg at this account and asset up to the date, newest first, each with its signed quantity and its own day. The opening balance stands among them by the rule of step 2.2, with a line: "Counted from here. What is older is history and doesn't change the amount." A leg that is dated after the chosen day says so. An account in snapshot mode shows the statement that gives the balance.
- **Second click:** `/operations/:operationId`: the facts by role, components and lots, the excerpts with their place in the document, the history of revisions with reasons, and links to the related operation and the related asset, which the operation's `facts` name. A voided operation shows the facts it stated last, and that they no longer count. The evidence of an opening or a statement stands on the first page already, because its list has it.
- Units on their way lead to their transfer.
- `/operations`: all operations, newest first, by account, asset, type and dates, all in the address, with the voided ones.
- An excerpt is shown as text, with the page, or the sheet and cells, or the rows.
- An operation without evidence says that it was entered by hand.

**Files.** `app/routes/why.tsx`, `app/routes/operation.tsx`, `app/routes/operations.tsx`, `app/routes/home.tsx`, `app/.server/screens/why.ts`, `app/.server/screens/operation.ts`, `app/.server/screens/operations.ts`, `app/.server/screens/stated.ts`, `app/components/panel.tsx`, `app/components/evidence.tsx`, `app/components/history.tsx`, `app/view/filters.ts`, `tests/browser/why.spec.ts`

**Tests to write first.** `why.spec.ts`: for each holding on the assets screen, two clicks to an excerpt, counted; a tax that belongs to a dividend leads to it; an excerpt with `<script>` and with one word of 4,000 letters; three revisions, one of them a void; a transfer sent before the date and received after it; hidden amounts cover the excerpts; the back button returns to the same place in the list.

**Done when.** `npm run test:browser -- why` passes, with the count of clicks in the test.

### 2.3.1 The original file
**Goal.** The file behind an excerpt can always be opened.

**Build.** `/statements/:importId/file`, a resource route that passes the API's bytes on as an attachment ([Files](architecture.md#files)), the kind `download` in the API client, and "Open file" beside each excerpt. `original_unavailable` and `object_store_unavailable` as a page in words, because the link opens as a document.

**Files.** `app/routes/statement.file.ts`, `app/.server/api/client.ts`, `app/.server/api/imports.ts`, `tests/server/download.test.ts`, `tests/browser/why.spec.ts`

**Tests to write first.** `download.test.ts`: the browser gets the first bytes while the stand-in still holds the last; the headers; a name with quotes, a line break and Cyrillic letters; a stream that breaks off isn't a whole file; another person's import gets `404`; a person who goes away ends the request to the API.

**Done when.** `npm run test:server -- download` passes.

### 2.4 Rates and prices: what is missing and what is in use
**Goal.** A person sees which rates and prices a total rests on, how old they are, and what each missing one holds back.

**Tab.** Rates and first day (left side).

**Build.**
- `/rates` for the chosen date and currency. **Missing:** for each currency or asset, what it holds back, with the quantities. The currency that lacks a rate is the holding's key in the summary grouped by `currency`, which is the currency it is priced in. Nothing is worked out here.
- **In use:** each entry of `quotes_used` as a sentence, "1 USD = 2.70 GEL", with its day, its source, and its age in days if it isn't the chosen day's.
- Unknown quantities are listed apart: no rate helps there, a statement does.
- The list on the assets screen leads here.

**Files.** `app/routes/rates.tsx`, `app/.server/screens/rates.ts`, `app/.server/screens/names.ts`, `app/components/holding.tsx`, `app/components/frame.tsx`, `app/routes/home.tsx`, `tests/browser/rates.spec.ts`

**Tests to write first.** `rates.spec.ts`: a currency without a rate that holds back two accounts; a share without a price; a share whose price has no rate; an old quote; nothing missing.

**Done when.** `npm run test:browser -- rates` passes.

### 2.4.1 Entering a rate or a price, and forms that keep what was typed
**Goal.** A partial total can be completed on the spot. This is the first form, so it brings the parts that every later form uses.

**Waits for.** `portled-api 5.5.1`

**Tab.** Rates and first day (left side).

**Build.**
- `app/forms/` as [Forms](architecture.md#forms) and [ADR-0008](decisions/0008-forms-keep-their-key-and-their-text.md) say, without the key, which step 3.3 adds: field names as the API's paths, `toBody`, `FormAnswer`, `refused`, `useDraft`, `_person`, the summary at the top, the way back after a sign-in, and a `Form` that takes one submission at a time from the first event on, and after `saved` clears the draft and goes on. `useDraft` removes a draft from before the last signing out instead of restoring it.
- The form for `POST /quotes`. **The direction of a rate is a sentence with one gap:** "1 CAD = [ ] USD". A button turns it round, "1 USD = [ ] CAD", empties the gap and says why. Both directions are always there, also between currencies that the person has never used. Under the field stands what will be saved, as a whole sentence.
- A price names the asset, its unit and the currency. The date starts with the chosen one, the source is required.
- After saving: back to where the person came from, with the total as it is now. The form's entry in the history is replaced.
- **The version is marked in the draft before it is sent**, and only a definite answer clears the mark. An unknown outcome, and a form that opens with a mark, read the quotes of that day and asset first and say whether the rate is there. Only then is Save offered. `POST /quotes` takes no key, so sending it again blindly would record it twice.

**Files.** `app/forms/*`, `app/routes/rates.new.tsx`, `app/.server/api/portfolio.ts`, `app/.server/api/page-failure.ts`, `app/.server/screens/quote-entry.ts`, `app/.server/screens/frame.ts`, `app/.server/screens/rates.ts`, `app/.server/screens/assets.ts`, `app/routes/rates.tsx`, `app/routes/home.tsx`, `app/routes/signed-in.tsx`, `app/view/view.ts`, `app/components/entry-link.tsx`, `app/components/saved-note.tsx`, `app/components/currency-options.tsx`, `app/components/field.tsx`, `app/components/error-page.tsx`, `tests/unit/forms.test.ts`, `tests/browser/rate-entry.spec.ts`, `tests/browser/screen.ts`, `tests/server/form-answers.test.ts`, `tests/support/portfolio.ts`, `tests/e2e/rate-entry.spec.ts`

**Tests to write first.**
- `forms.test.ts`: names to a body with lists; a refusal of a path that isn't on the form goes to the top.
- `rate-entry.spec.ts`: a rate completes the total; both directions send what they say, also for a currency that is new to the person; `not_positive` stands beside the field; a double click, and Enter pressed twice, send one request; **the page is reloaded while the save is under way, and the server is restarted then**, each with the rate saved and not saved: the form looks it up before it offers Save, and nothing is sent by itself; the server is restarted while the form is half filled, and after the way through Keycloak the text is there; **the session is gone when Save is pressed**, and after the sign-in the form shows the text and which quotes are there, and nothing was sent; a reload keeps what was typed; after a save, a reload and the back button send nothing; a draft from before the last signing out isn't restored, as in a tab that was closed and brought back; another person signs in in the same browser and neither sees it nor can send it; pressing the button to sign out removes it, also when Keycloak's page is never answered.

**Done when.** Those tests pass, and the end-to-end test completes the demo portfolio's total with a Canadian rate.

### 2.4.2 Updating all rates and prices at once
**Goal.** Once a month a person brings every rate and price up to date in one go.

**Tab.** Rates and first day ("Update all").

**Build.**
- `/rates/update`: a row for each quote in use and for each missing one, in the direction in which it is in use, with its last value and day beside the empty field. One day and one source for all, the chosen date at first, and a row can have its own source.
- **Each row is a request of its own.** An empty row isn't sent. The rows are sent one after the other, and each shows its own answer: saved, refused with the reason beside it, or unknown. A saved row is never sent again, also after a reload: the draft knows which those are.
- Each row has its own mark. After an unknown outcome, or when the page opens with a marked row, that row's quote is looked up before it can be sent again.
- `Rows` in `app/forms/` holds this, and step 3.2 uses it for balances.
- At the end the total as it is now, and what still keeps it partial.

**Files.** `app/routes/rates.update.tsx`, `app/routes/send-quote.server.ts`, `app/forms/rows.tsx`, `app/forms/row-values.ts`, `app/forms/values.ts`, `app/forms/quotes-there.tsx`, `app/forms/form.tsx`, `app/forms/drafts.ts`, `app/components/missing.tsx`, `app/.server/screens/rates.ts`, `app/.server/screens/quote-entry.ts`, `app/routes/rates.tsx`, `tests/browser/rates-update.spec.ts`, `tests/unit/rows.test.ts`, `tests/server/form-answers.test.ts`

**Tests to write first.** `rates-update.spec.ts`: three rates of which the second is refused, corrected, and only that one sent again; an empty row; a missing price beside rates; an answer that was lost, with the quote there and with it missing; the session gone after the first row; a double click.

**Done when.** `npm run test:browser -- rates-update` passes.

---

## Stage 3 — Recording by hand

### 3.1 Settings and institutions
**Goal.** A person sets the currency they think in and the banks, brokers and others they deal with.

**Tab.** Rates and first day (right side, steps 1 and 2).

**Build.**
- `/settings`: the display currency, and the consent to an outside service with what it means. The API's other settings, goal and spending, aren't shown: nothing in this release uses them.
- `/institutions/new` and `/institutions/:institutionId` to change one.
- An unknown outcome reads the list again and shows whether the institution is there.

**Files.** `app/routes/settings.tsx`, `app/routes/institution*.tsx`, `app/.server/api/catalog.ts`, `tests/browser/settings.spec.ts`, `tests/browser/institutions.spec.ts`

**Tests to write first.** Changing the display currency changes the screens without `in` in the address, and leaves one with it alone; every country can be chosen; an institution made, renamed, made with a double click and made with an answer that was lost: one institution each time.

**Done when.** `npm run test:browser -- settings institutions` passes.

### 3.1.1 Accounts: opening, changing and closing one
**Goal.** Every place where a person keeps something is an account, and stays in view after it is closed.

**Build.**
- `/accounts/new`: the kind in words, the institution (needed except for a wallet or a pension whose provider isn't known, which the API decides), a label, the currencies, the country where it is kept for a wallet, the day it was opened if known, and whether it may go below zero. How it is followed: by entries, or by its statements alone, which is offered first for a pension.
- The currencies are those that the person knows of now. The list can't be changed later, and doesn't have to be: money in any other currency can be recorded all the same, and the form says so.
- `/accounts/:accountId/edit`: label, opening day, a pension's provider once known.
- Closing on a day, with what that means, and correcting that day. A closed account stays in the list and in history.

**Files.** `app/routes/account.new.tsx`, `app/routes/account.edit.tsx`, `app/routes/account.close.tsx`, `app/.server/api/catalog.ts`, `tests/browser/accounts.spec.ts`

**Tests to write first.** `accounts.spec.ts`: one of each kind; a double click makes one account, and so does an answer that was lost; `missing` at `institution_id`; `legs_after_closing` and `snapshots_after_closing` beside the closing day; `legs_before_opening` beside the opening day; a closed account on a day before and after.

**Done when.** `npm run test:browser -- accounts` passes.

### 3.2 Balances
**Goal.** A person says what an account held on a day, as a starting point or from a statement, and corrects it.

**Tab.** Account (both buttons of the box), Add (under More).

**Build.**
- `/accounts/:accountId/balances/new` with the two purposes in words: "The ledger counts from this day" and "Compare with this statement". For several assets of the account at once, with `Rows` of step 2.4.2: each its own request, and each with its own answer in the form.
- The parts that a statement gives (available, blocked, restricted, on its way), under More.
- `opening_exists` offers the two ways out: count from the earlier day (`adopt_as_opening`), or correct the starting point, with what each does.
- Correcting a balance with a reason, and its earlier versions.
- "Correct the balance" on the account page leads to the form with account, asset and day filled in. "Add the missing operation" comes with step 3.3.
- The shortfall of `insufficient_quantity` in words: how much, on which day, at which account. Step 3.3 uses the same component.
- Every currency can be chosen, the account's own first, then the person's.

**Files.** `app/routes/balance.new.tsx`, `app/routes/balance.correct.tsx`, `app/routes/send-balance.server.ts`, `app/.server/screens/balances.ts`, `app/.server/api/ledger.ts`, `app/forms/balance-fields.tsx`, `app/forms/balance-values.ts`, `app/forms/rows.tsx`, `app/forms/form.tsx`, `app/components/shortfall.tsx`, `app/components/radio-field.tsx`, `app/routes/account.tsx`, `tests/browser/balances.spec.ts`, `tests/server/balances.test.ts`

**Tests to write first.** `balances.spec.ts`: a starting point, a statement that matches and one that differs, a pension's statement; a balance in a currency that is new to the person; two of three saved and the third refused, and sending again sends only the third; a double click; an earlier starting point; `insufficient_quantity` in words; a correction; an unknown outcome that finds the balance there.

**Done when.** `npm run test:browser -- balances` passes.

### 3.2.1 The first day
**Goal.** A person who starts with nothing gets to a first correct total without reading anything.

**Tab.** Rates and first day (right side).

**Build.** The guide on the assets screen, until a first account has a balance: the currency, a bank, broker or wallet, an account with what it held on a day they are sure of, then what happened since. The last one is only words here: step 3.3 adds its link for entries by hand, and step 4.1.1 the one for a statement. Each of the others shows what is done and leads to its form, and that form leads back. The state comes from the API's data alone: settings, institutions, accounts, positions. Once an account has a balance the total is in the guide's place.

**Files.** `app/routes/home.tsx`, `app/components/first-day.tsx`, `app/.server/screens/first-day.ts`, `tests/browser/first-day.spec.ts`, `tests/e2e/first-day.spec.ts`

**Tests to write first.** `first-day.spec.ts`: from an empty portfolio to a total, using only what the screen says; leaving in the middle and coming back; a person whose only account has no known balance yet.

**Done when.** `npm run test:browser -- first-day` passes, and the same journey passes in `tests/e2e/first-day.spec.ts` on the real system.

### 3.2.2 Balances: findings left open by review
**Goal.** The same amount written another way is never recorded a second time. A balance of a purpose that Portled doesn't know isn't called a statement.

**Follows.** Step 3.2. It doesn't need step 3.2.1.

**Tab.** Account.

**Build.**
- After a lost answer, what stands in the fields is compared with each marked version by decimal value for a valid amount, and as now for every other field. Both pages with several requests (`/rates/update` and the new balances) and `Form` are checked for this.
- A balance of an unknown purpose is shown in neutral words.
- The test of a first starting point starts from an account that has none for that asset.

**Files.** `app/forms/row-values.ts`, `app/forms/rows.tsx`, `app/forms/form.tsx`, `app/forms/values.ts`, `app/forms/balance-fields.tsx`, `app/text/en.ts`, `tests/browser/balances.spec.ts`

**Tests to write first.** A browser test in `balances.spec.ts` that changes only how a recorded amount is written, after a lost answer; the same for `/rates/update` and for a `Form` if they have the fault; a balance of an unknown purpose.

**Done when.** `npm run test:browser -- balances` passes, and no change of formatting alone sends a second request.

### 3.3 Adding an operation: money in and money out
**Goal.** The frame of every entry form, proven with the two simplest kinds, and safe against a double click and a lost answer.

**Tab.** Add.

**Build.**
- `/operations/new/:type` with the kinds as `Choice`, only those that exist so far. Changing the kind keeps date and account.
- Beside the form, what the account held at the end of the day before, from `GET /positions`.
- **The `Idempotency-Key`** in `app/forms/` as [ADR-0008](decisions/0008-forms-keep-their-key-and-their-text.md) decides, with every answer of its table. **After `idempotency_key_reused` the earlier version is sent once more with the same key**, and the operation that the API then names is shown beside what was typed. Step 3.7 adds the button that corrects the one to the other. "Save" and "Save and add another", which keeps date and account and takes a new key.
- `insufficient_quantity` in words beside the amount: how much is short, on which day, and at which account, also when that day is later than the entry's.
- **The links that lead here:** "Add the missing operation" beside a difference on the account page, with account, asset and day filled in, and "Add what happened since, by hand" in the guide of the first day and, once it is gone, beside the total.
- After saving: the operation, or for an entry after the chosen date, the note that it isn't counted there yet.
- `cash_in` and `cash_out`, in a currency or in another asset that is in the catalog already.

**Files.** `app/routes/operation.new.tsx`, `app/forms/key.ts`, `app/forms/operations/cash.tsx`, `app/.server/api/ledger.ts`, `app/routes/account.tsx`, `app/routes/home.tsx`, `app/components/first-day.tsx`, `tests/browser/cash.spec.ts`, `tests/browser/sent-twice.spec.ts`

**Tests to write first.** `sent-twice.spec.ts`: a double click sends one key; after a refusal the corrected form is saved with the same key; the answer is lost, the form is sent again unchanged and the operation is shown; the answer is lost, the amount is changed, the API gets the changed content, then the first one again, both with the same key, and the screen shows the saved operation and what was typed; two answers are lost in a row, with two contents; **the page is reloaded while the save is under way, and the server is restarted then**: the form sends the newest marked version again by itself, with the same key, and shows the operation, once with it saved before and once not; an older version was the saved one; **the session is gone when Save is pressed**: after the sign-in the form finishes the save by itself, says so, and there is one operation; a form without a key is refused. `cash.spec.ts`: the shortfall today and on a later day; `account_closed` beside the date; both links open the form with what they know filled in.

**Done when.** Those tests pass, and `tests/e2e/keys.spec.ts` shows on the real API that a refused key can be used again with other content, that a used one gets `idempotency_key_reused`, and that the earlier content sent again gives the same operation and records nothing.

### 3.3.1 Transfers
**Goal.** Money or units move between a person's own accounts, also while they are on their way.

**Build.** `transfer` with both accounts, the day sent, the day received or "not yet", and fees. Fees are a list of rows, each with account, asset, amount and its own day if it differs. Several fees, also in a third asset. A transfer on its way is shown on both account pages, and "It has arrived" completes it: a correction whose `replace` is the transfer's `facts` as the API gave them, with `received_on` added. **It is never put together from the legs**: they don't hold everything that was stated. A transfer of securities or crypto takes no lots here. Step 3.5.1 adds them.

**Files.** `app/forms/operations/transfer.tsx`, `app/forms/FeeRows.tsx`, `app/routes/operation.arrived.tsx`, `tests/browser/transfers.spec.ts`

**Tests to write first.** `transfers.spec.ts`: the same day; on its way, and then arrived; a network fee in another coin; `received_before_sent`, `same_account` and a refusal at `fees.1.quantity` beside their fields; `stale_revision` when it arrived twice; the request that completes a transfer with two fees and named lots equals its facts but for `received_on`.

**Done when.** `npm run test:browser -- transfers` passes.

### 3.3.2 Intermittent browser failures
**Goal.** Resolve the intermittent sign-in and post-login ledger failures that block the browser gate.

**Follows.** Step 3.3.1.

**Build.** Reproduce the failures from a cold start with the unfiltered `./scripts/checks` gate, using four Chromium workers and zero retries. Use safe phase timings to locate each failure and establish which, if any, share a cause. Make the smallest fix supported by the evidence. Keep the existing assertions, time limits, and normal suite parallelism.

**Tests to write first.** Add a regression that fails for each confirmed cause. Use the affected account tests to verify the fix under normal four-worker load.

**Done when.** The cause of each failure is established, the regression tests pass with the fix, and the unfiltered `./scripts/checks` gate passes with four workers and zero retries. Passing reruns alone leave the findings open.

### 3.3.3 Transfers: findings left open by review
**Goal.** A restored arrival draft uses the transfer revision the person explicitly accepts. A cleared asset stays clear when the entry kind changes.

**Follows.** Step 3.3.2.

**Build.**
- Compare the restored arrival draft's expected revision with the loader's revision. Keep a stale draft closed and offer to apply its receipt date and reason to the latest pending revision. On acceptance, take the replacement from that revision's transfer facts. Let the form finish outstanding marks with their original requests and keys.
- Clear the retained cash currency when the person explicitly clears the asset in Transfer.

**Files.** `app/routes/operation.arrived.tsx`, `app/routes/operation.new.tsx`, `tests/browser/transfers.spec.ts`.

**Tests to write first.** In `transfers.spec.ts`, reload a stale arrival draft, apply its date and reason explicitly, verify the revision and replacement facts, and cover replay of an outstanding mark. Switch from Money in with GEL to Transfer, clear the asset, and switch back.

**Done when.** `npm run test:browser -- 'tests/browser/transfers\.spec\.ts$'` passes. The correction uses the latest facts only after explicit acceptance, outstanding marks replay the original request under its original key, and Money in stays clear after the asset is cleared in Transfer.

### 3.4 Exchange
**Goal.** One currency becomes another, with both sides as the bank booked them.

**Tab.** Add (as drawn).

**Build.** `fx` with debit and credit, each with account, currency, amount and day, and fees. The day of the credit follows the debit's until it is changed. No rate is shown, because working one out would be a calculation. Both sides offer every currency.

**Files.** `app/forms/operations/fx.tsx`, `tests/browser/exchange.spec.ts`, `tests/e2e/new-currency.spec.ts`

**Tests to write first.** `exchange.spec.ts`: the approved screen, with 300.00 USD short on 1 October and the text kept; two days; one account with two currencies; a fee; a currency that is new to the person. `tests/e2e/new-currency.spec.ts`: on the real API, a person who has only ever used GEL exchanges into a currency they never had, sees it on the assets screen without a value, and enters its rate.

**Done when.** Both pass.

### 3.4.1 Income, fees and tax
**Goal.** Interest, dividends, fees and withheld tax, with the parts that a statement discloses.

**Build.** `interest` and `dividend` with the net amount that arrived, and under "What the statement also says" the gross amount, tax and fees, for information, as the form says. The asset that a dividend was paid on. `fee` and `tax_withheld`, with the operation they belong to, chosen from the account's latest ones. Every currency can be chosen. The form says that the net amount is what is recorded. It doesn't check that the parts add up.

**Files.** `app/forms/operations/income.tsx`, `app/forms/operations/charge.tsx`, `tests/browser/income.spec.ts`

**Tests to write first.** `income.spec.ts`: a dividend with gross and tax, and its request; interest alone; interest in a currency that is new to the person; a fee that belongs to a dividend; a refusal at `components.withholding.0.amount` beside its field.

**Done when.** `npm run test:browser -- income` passes.

### 3.4.2 Income, fees and tax: findings left open by review
**Goal.** A restored fee or withheld tax draft identifies its linked operation even when the latest-operations list omits it, and asynchronous lookup status and failure notices are announced in a live region.

**Follows.** Step 3.4.1.

**Build.**
- In the fallback `<option>` for a restored `related_operation_id` not present in the latest-operations list, display the stored operation type, date, unit, amount (respecting hidden amounts), and distinguishing ID instead of a bare "Selected operation".
- Keep a `<Message tone="note">` live region mounted for the latest-operations lookup and announce lookup failure and empty-result messages there.

**Files.** `app/forms/operations/charge.tsx`, `app/text/en.ts`, `tests/browser/income.spec.ts`.

**Tests to write first.** In `income.spec.ts`, reload a fee draft with a linked dividend when `/operations/latest` returns an empty list and verify the fallback option identifies the stored dividend (both with amounts visible and with amounts hidden). Verify that lookup failure (`503`) and empty-result notices are announced inside a live region.

**Done when.** `npm run test:browser -- income` passes, the restored fallback option identifies the stored linked operation while respecting hidden amounts, and async lookup status and errors announce in a live region.

### 3.5 The catalog of assets
**Goal.** Each share, fund or coin is there once, whichever broker or wallet holds it.

**Build.** `/assets` with search by name or identifier, `/assets/new` and `/assets/:assetId`: name, class, and identifiers (ISIN, ticker with exchange, contract address with network) as rows. `asset_identifier_exists` leads to the asset that has it, and offers to use that one. A form that needs an asset can add one and come back with what was typed.

**Files.** `app/routes/assets*.tsx`, `app/.server/api/catalog.ts`, `tests/browser/assets-catalog.spec.ts`

**Tests to write first.** `assets-catalog.spec.ts`: a share by ISIN, a coin by contract; `invalid_isin` beside its row; the identifier of another asset; adding an asset out of a half-filled form.

**Done when.** `npm run test:browser -- assets-catalog` passes.

### 3.5.1 Buying, selling and lots
**Goal.** Trades are recorded with their costs, and a person says which purchase a sale comes from when the ledger can't know.

**Build.**
- `buy` and `sell` with the account that keeps the units and the one that pays, the amount and its currency, the day of the trade and of settlement, and fees.
- `/assets/:assetId/lots` on the chosen date: each lot at each holder with day, quantity and cost, and the units that no lot accounts for, with the reason in words.
- For a sale, and for a transfer of units: a list of the lots at that account, with a quantity for each. If the person names none, the form says what the API then does: it takes the only lot there is, or leaves the question open.
- An operation whose lots are open says so. Step 3.7 adds the way to the correction. No order is suggested.

**Files.** `app/forms/operations/trade.tsx`, `app/forms/operations/transfer.tsx`, `app/forms/LotRows.tsx`, `app/routes/asset.lots.tsx`, `app/.server/api/portfolio.ts`, `tests/browser/trades.spec.ts`

**Tests to write first.** `trades.spec.ts`: buying with a fee; selling from two lots; `lots_exceed_quantity`, `lot_not_available` and `lot_allocation_conflict` with the operations it names; a transfer with lots; a lot with unknown cost; units without a lot.

**Done when.** `npm run test:browser -- trades` passes.

### 3.5.2 The catalog of assets: findings left open by review
**Goal.** An identifier edit preserves a name changed in another tab. Confirming a registration after a lost answer returns the asset to the draft that asked for it.

**Follows.** Step 3.5.

**Build.**
- Compare normalized asset names across the draft, the original values and marked versions. Use the same normalization when building the PATCH.
- Give a confirmed registration version a return address carrying the matching asset and the pending registration token. Use it for "It is saved, go back".

**Files.** `app/forms/asset-values.ts`, `app/forms/form.tsx`, `app/routes/assets.new.tsx`, `tests/browser/assets-catalog.spec.ts`.

**Tests to write first.** In `assets-catalog.spec.ts`, add a trailing space to `Example Share`, rename the asset to `Updated elsewhere` in another tab, and edit the ISIN in the first tab. Verify that the PATCH contains only identifiers and the ledger keeps the new name. From a transfer with an asset already selected and a quantity entered, lose the registration response, confirm the new asset by lookup, and use "It is saved, go back". Reload the transfer and verify its new asset and retained fields.

**Done when.** `npm run test:browser -- assets-catalog` passes. The identifier edit preserves the concurrent rename, and the primary recovery action returns the confirmed asset to the transfer draft, where the selection and the typed fields survive reload.

### 3.5.3 Buying, selling and lots: findings left open by review
**Goal.** Links on the lots and asset detail screens meet target-size minimums, lot loading recovers automatically after an interrupted save without stealing focus after a failed reload, and the architecture document and routing skill name the lots helpers.

**Follows.** Step 3.5.1.

**Build.**
- Style links on `/assets/:assetId/lots` with `min-height: var(--target)` (`display: inline-flex; align-items: center`), wrap multi-node link text so long words break, and add `flex-wrap: wrap` to `.pages`. Render "View lots" on `/assets/:assetId` as a `<LinkButton>` or `min-height: var(--target)` link inside a flex-wrap gap container matching `account.module.css`.
- Reload lots automatically in `LotRows` when `readOnly` becomes `false` after an interrupted save settles into an editable refusal or unknown state, skipping the fetch when `answer !== null`.
- Reset `isPressedRef.current` in `loadForSelection` and when `answer !== null && loaded === null` so a failed manual reload does not steal focus on a later account or asset selection change.
- Add `operation.lots.ts` to `docs/architecture.md` and `app/forms/LotRows.tsx` and `app/routes/operation.lots.ts` to `.agents/skills/writing-routes/SKILL.md`.

**Files.** `app/routes/asset.lots.tsx`, `app/routes/asset.lots.module.css`, `app/routes/assets.detail.tsx`, `app/forms/LotRows.tsx`, `docs/architecture.md`, `.agents/skills/writing-routes/SKILL.md`, `tests/browser/trades.spec.ts`.

**Tests to write first.** In `trades.spec.ts`, assert interactive link heights are at least 44 px at 360 px and at least 24 px at 1280 px on `/assets/:assetId/lots` and `/assets/:assetId`; reload a sell or transfer with a pending mark that settles into a refusal and verify lots load automatically; fail a manual "Show lots for this day" reload with `503`, then change the account or asset select and verify focus stays on the select when automatic loading succeeds. Run `node scripts/check-skills.ts`.

**Done when.** `npm run test:browser -- trades` and `node scripts/check-skills.ts` pass. Links meet target sizes at 360 px and 1280 px, lots load automatically after an interrupted save settles, failed manual reloads do not steal focus on later select changes, and the docs and skills list `operation.lots.ts` and `LotRows.tsx`.

### 3.6 Blocked units
**Goal.** What is held but can't be used is known as such.

**Build.** `restrict` and `release` with quantity, day and what blocks or releases the units, which the API requires as text. What is blocked on the day before stands beside the form.

**Files.** `app/forms/operations/restriction.tsx`, `tests/browser/blocked.spec.ts`

**Tests to write first.** `blocked.spec.ts`: 200 of 600 shares blocked, and seen on the assets screen; releasing more than is blocked, with the shortfall in words.

**Done when.** `npm run test:browser -- blocked` passes.

### 3.6.1 Deposit terms
**Goal.** A term deposit shows until when its money is locked, and at what rate.

**Tab.** Assets (Deposit 41).

**Build.** On a term deposit's page, the terms in effect on the chosen date, and a form for a version from a day on: rate, maturity, compounding, top-ups, renewal, early withdrawal, notes and expected payments. "The contract doesn't say" is a choice of its own for each optional term. A version for a day that has one replaces it whole, and the form says so and starts with it. The assets screen, which has said "locked until" since step 2.1, now follows what is entered here.

**Files.** `app/routes/account.terms.tsx`, `app/.server/api/catalog.ts`, `tests/browser/terms.spec.ts`

**Tests to write first.** `terms.spec.ts`: first terms, a second version, replacing one; a rate with 8 places; `null` and `false` for top-ups kept apart; an expected payment with an unknown currency beside its row; the assets screen before and after a second version takes effect.

**Done when.** `npm run test:browser -- terms` passes.

### 3.7 Corrections and voids
**Goal.** A mistake is corrected with a reason, and what was recorded before stays in view.

**Tab.** Account (right side).

**Build.**
- "Correct" opens the form of the operation's type with the facts of its current revision, a required reason and `expected_revision`. The kind can be changed. **The API gives the facts in the form that `replace` takes**, and the names of the form's fields are those of `replace`. So they go in as they come, and nothing is translated. What the form doesn't show goes back unchanged.
- "Void" asks in a dialog for the reason, and says what it does and doesn't delete.
- Afterwards the balances before and after, as the API returns them, and the history with the new revision.
- `stale_revision` shows the newer revision beside what was typed. `lot_allocation_conflict` and `insufficient_quantity` name the operations and the day.
- **A purchase that a later operation draws on can't be corrected**, whatever changes, because a correction opens a new lot. The screen says so, names the later operations, and says that they have to be corrected or voided first. It doesn't offer to try again.
- A voided operation can be recorded again from its page. The API gives the facts it stated last, so the form starts with them, and sending it makes the operation active again. An operation with open lots leads here.
- **After a lost answer** (step 3.3) the saved operation can be corrected to what was typed: the form opens with that draft, and with the saved operation's revision.
- With amounts hidden the form asks to show them first.

**Files.** `app/routes/operation.correct.tsx`, `app/routes/operation.void.tsx`, `app/routes/operation.tsx`, `app/routes/operation.new.tsx`, `tests/browser/corrections.spec.ts`, `tests/e2e/corrections.spec.ts`

**Tests to write first.** `corrections.spec.ts`: the approved screen, 2,070 for 2,700; a field that the form doesn't show comes back unchanged; a void, and recording it again with the facts it had; a newer revision; a purchase that was sold from; a saved operation corrected to what was typed after a lost answer. `tests/e2e/corrections.spec.ts`: on the real API, each of the twelve types is corrected in nothing but its reason, and its facts are the same afterwards.

**Done when.** Those tests pass.

---

## Stage 4 — Statements

### 4.1 The list of statements and where each one stands
**Goal.** A person sees each uploaded file, where it stands, and what they can do about it.

**Waits for.** `portled-api 5.6`, `portled-api 5.7`

**Tab.** Statements.

**Build.**
- `/statements`, newest first, a page at a time: the file's name, the `accounts` that the document names, each with the person's account if it is mapped, or else its own label and last digits, the `period`, and one sentence on where it stands. Until a file has been read, counts, accounts and period aren't known, and it says so:
  - being read, with "Waiting to be read since 22 Dec" for `queued`, and that nothing else has to wait. **It doesn't say whether the extractor is running.**
  - in review: "3 of 14 items need you", from `item_counts`, or that nothing needs them any more
  - recorded, with the counts of created, linked and skipped
  - failed: the reason in words, and what the person can do. Step 4.1.1 adds the button to upload again.
- A file that was uploaded before says so, with the day of the earlier one. Step 4.2 makes the files links.
- [Waiting for an import](architecture.md#waiting-for-an-import) as `useWaiting`, with a new state announced in a live region.
- An unknown stage is shown in general words.

**Files.** `app/routes/statements.tsx`, `app/components/useWaiting.ts`, `app/components/ImportState.tsx`, `app/.server/api/imports.ts`, `tests/browser/statements.spec.ts`, `tests/unit/waiting.test.ts`

**Tests to write first.** `statements.spec.ts`: each stage and each `failure_reason`; an unknown stage; counts, accounts and period unknown; an account that isn't mapped; a period with one end. `waiting.test.ts`: the pauses, a hidden tab, the end after ten minutes, a new start.

**Done when.** Those tests pass, and with a clock moved by twenty minutes an open, untouched tab sends nothing more.

### 4.1.1 Uploading, and the question about consent
**Goal.** A statement gets in, however large, and nobody's text goes to an outside service without their word.

**Tab.** Statements.

**Build.**
- The upload: a field and a place to drop files, PDF, XLSX, XLS and CSV up to 25 MB each. Several files go one after the other, each with its own key and its own answer. The account can be named, and doesn't have to be. An empty `account_id` or `language` isn't sent at all.
- The action passes the body on ([Files](architecture.md#files)). The kind `upload` in the API client.
- **Consent.** While it is off and nothing has been uploaded yet, the question comes before the field can be used: reading a statement sends the text it needs to a model provider outside this system, it can be changed in the settings at any time, and without it a file is stored but reading it may fail, and it then has to be uploaded again. "Allow" sets it. "Not now" opens the field for this visit. While it is off, a line above the field keeps saying so.
- `cloud_processing_disabled` on a failed import leads to the question and to uploading again, and each other failure that a new upload can solve has "Upload again".
- "Add what happened since, from a statement" in the guide of the first day leads here.
- Refusals in words: too large, empty, storage not available. After an unknown outcome the same file is sent again with the same key.
- `scripts/e2e read`, which has portled-api's controlled extractor read what is waiting ([End to end](testing.md#end-to-end)).

**Files.** `app/routes/statements.upload.tsx`, `app/forms/Upload.tsx`, `app/forms/Consent.tsx`, `app/components/first-day.tsx`, `app/routes/statements.tsx`, `app/.server/api/client.ts`, `app/.server/api/imports.ts`, `scripts/e2e`, `tests/server/upload.test.ts`, `tests/browser/upload.spec.ts`, `tests/e2e/upload.spec.ts`

**Tests to write first.**
- `upload.test.ts`: the stand-in has the first bytes while the browser still holds back the last; the parts arrive unchanged; a token with 100 seconds left is renewed before; a file of 25 MB and one byte reaches the stand-in, and its `file_too_large` is what the person reads; a body of 25 MB, 64 KB and one byte gets `413` from us, with and without a `Content-Length`, and the stand-in's request ends; a file of exactly 25 MB passes; storage unavailable; the connection lost.
- `upload.spec.ts`: the question before the first upload, "Not now", and "Allow"; three files of which the second is refused; a reload while one is under way leads to the list first; without an account the request has no `account_id` and no `language`, and with one it has it; the guide's link; dropping a file and choosing one with the keyboard.

**Done when.** Those tests pass, and `tests/e2e/upload.spec.ts` on the real system: `bank_a_deposit_gel.xlsx` waits, is read and stands in review, and `password_protected.pdf` ends with its reason in words.

### 4.2 Reading a review
**Goal.** A person sees what a statement says, item by item, beside its source, and which items need them.

**Waits for.** `portled-api 5.6.1`

**Tab.** Review, Phone (third).

**Build.**
- `/statements/:importId`, to which each file of the list now leads, also the earlier one of a file that was uploaded twice: the counts as the API gives them: how many items there are, how many need the person, how many are ready as proposed and how many are decided. The items in the document's order, a page at a time, each in words with its amount and whether it is ready.
- **"Next that needs you"** asks the API for the first item that needs a decision after the current place in the document. If there is none, it asks once more from the start. It never goes through pages.
- **An item's page reads that one item by its ID**, whatever page of the list it is on.
- `/statements/:importId/items/:itemId`, beside the list where there is room: the item's fields, extracted and edited apart from each other, its accounts, its excerpts with their place, its issues in words, and what the proposal would do. For spreadsheets and CSV the cited rows as text.
- **Whether an item is ready is the API's flag, `clear`.** The interface never works it out from issues and proposals.
- What an item may already be: its candidates, each as the record it names, with its account, day and amount. A candidate that is another item leads to it.
- Issues in words, with their details: the difference of a balance that doesn't add up, which side is missing, which value can't be stored. An issue's `detail_code` is the extractor's own note for diagnosis and is never shown.
- An import that is recorded shows the same, read-only, and each item leads to the record that it made or was linked to, as the API names it. An operation has its own page. A balance and deposit terms don't: they lead to their account, on the day they are for.

**Files.** `app/routes/statement.tsx`, `app/routes/statement.item.tsx`, `app/routes/statements.tsx`, `app/.server/screens/review.ts`, `app/components/ReviewItem.tsx`, `app/components/Issue.tsx`, `app/components/Candidate.tsx`, `tests/browser/review.spec.ts`

**Tests to write first.** `review.spec.ts`: the approved screen, 14 items of which 3 need the person; each issue code, and an unknown one; each kind of candidate; an item without an account; an edited field beside the extracted one; markup in an excerpt; a recorded import; 600 items of which the 598th needs the person, reached with one call and opened with one more; the last one that needs the person is before the current place.

**Done when.** `npm run test:browser -- review` passes.

### 4.3 Deciding: accounts, recording, linking and skipping
**Goal.** Every item that needs a person can be settled where it stands.

**Tab.** Review (right side).

**Build.**
- The account of an item, chosen once for the whole file, with the number of other items it settled, as the answer lists them. A new account can be made on the way.
- "Same, link them" for a candidate, "Separate, record it", and "Skip" with a reason. For a balance, whether the ledger should count from it.
- Each change is a `PATCH` with `expected_revision` and no key. `stale_revision` shows what changed. An unknown outcome reads that item and the import's revision again, and shows what is decided.
- A decision can be changed until the file is recorded. After one, the import is read again, because the answer to a change has no counts. The focus goes to the next item that needs the person, and what else changed is announced.
- `not_classified`, `not_active`, `candidate_already_linked` and `import_not_in_review` in words.

**Files.** `app/routes/statement.item.tsx`, `app/forms/review/*`, `app/.server/api/imports.ts`, `tests/browser/deciding.spec.ts`

**Tests to write first.** `deciding.spec.ts`: mapping an account settles eleven items; linking the dividend of the approved screen; recording it apart; skipping with a reason; two tabs at once; a decision that a later change cleared; a refusal of each kind.

**Done when.** `npm run test:browser -- deciding` passes, and `tests/e2e/review.spec.ts` on the real system: `bank_a_deposit_gel.xlsx`, uploaded without an account, is settled by naming one.

### 4.3.1 Correcting what was read
**Goal.** A value that was read wrong is corrected, and what the document says stays in view.

**Build.** "Edit" opens the item's fields: kind and type, days, amount and currency, quantity and asset, direction, parts and terms. Only changed fields are sent. A field can be cleared, or confirmed as it was read, which settles a doubt about it. The other account of a transfer. Amounts and dates that were read may be invalid: they are shown as text and typed anew.

**Files.** `app/forms/review/Edit.tsx`, `tests/browser/editing.spec.ts`

**Tests to write first.** `editing.spec.ts`: a currency for `$`; confirming an amount that OCR doubted; clearing a field sends `null`, and leaving it alone sends nothing; `2026-02-30` as read; deposit terms; a refusal at `edits.amount` beside its field.

**Done when.** `npm run test:browser -- editing` passes, and `tests/e2e/review.spec.ts` gives a currency to an item of `ambiguous_currency.csv`, which then no longer needs one.

### 4.3.2 Joining the two sides of a transfer or an exchange
**Goal.** Two rows of one statement that are one event are recorded once.

**Build.** An item whose other side is in the document shows it: proposed, or as a choice between several. "These belong together" and "Not together". A smaller receipt says what becomes of the difference, as the API gives it. A payment in that may be the receipt of a transfer offers to change its type. Linking a pair to a recorded transfer. A decision about one side shows on both.

**Files.** `app/forms/review/Join.tsx`, `app/routes/statement.item.tsx`, `tests/browser/joining.spec.ts`

**Tests to write first.** `joining.spec.ts`: a proposed pair, a choice between two, taking a pair apart, a fee on the way, a payment in that is a receipt, `not_joinable`.

**Done when.** `npm run test:browser -- joining` passes.

### 4.4 Recording the file
**Goal.** One click records the whole statement, once.

**Tab.** Review (the button), Statements (the result).

**Build.**
- "Record 14 items", which can be used once `needs_decision` is 0. Beside it stands how many are recorded as proposed and how many as decided, from the API's counts.
- **0 is no promise.** The ledger may have changed since the last matching, so the API can still refuse, and name items that looked ready. The page never says that it will work.
- `POST /imports/{id}/commit` with `expected_revision` and a key for the opened review, and the limit of 120 seconds with a page that says it may take a while.
- **Every way it can be refused**, each with its items or operations and the way on: `unresolved_items`, also when the ledger changed since; `stale_revision`; `insufficient_quantity`; `lot_allocation_conflict` with items and with recorded operations; `validation_error` at `items.<id>.<field>`; `import_not_in_review`.
- After an unknown outcome, when the page opens with a mark, or after `import_already_committed` or a reused key: the import is read, and its state is shown.
- The result: the counts, and from each item a link to its record, which the API names since portled-api 5.6.1.

**Files.** `app/routes/statement.tsx`, `app/forms/review/Record.tsx`, `app/.server/api/imports.ts`, `tests/browser/record-statement.spec.ts`

**Tests to write first.** `record-statement.spec.ts`: a double click; an answer that was lost, then again; two tabs; each refusal of the list; a restart of the server between review and recording.

**Done when.** `npm run test:browser -- record-statement` passes, and `tests/e2e/record-statement.spec.ts` uploads `bank_a_deposit_gel.xlsx` for a deposit in GEL opened on 1 October 2026 and records it on the real system, sends the commit twice, and finds each operation once, with its excerpt two clicks from the assets screen.

### 4.5 The page of a PDF with the cited place highlighted
**Goal.** The review shows the place in the statement that an item rests on.

**Tab.** Review (left side).

**Build.**
- The page as [ADR-0009](decisions/0009-pdf-pages-on-a-canvas.md) says, read from the download route, for items whose evidence has a `page`. Every cited place on the page is highlighted, the selected item's more strongly. Previous and next page.
- Page and box go together with the item: choosing an item turns to its page.
- `bbox` counts from the bottom left of the page. The design takes it before rotation and from the corner of the visible part, which the design of portled-doc-extractor will [confirm or change](https://github.com/sokol88-dap/portled-platform/blob/main/docs/system/contracts.md#open-points-for-the-extractors-design). One function holds this, so that a change is one place.
- On a phone the page is behind a button. The excerpt always stands beside it as text, and the canvas has a name that says file and page.
- With amounts hidden the page isn't drawn. A page that can't be drawn says so, and the rest of the review goes on.
- Files of pdf.js are copied at build time, without its sandbox. The image's build needs the script too, so the Dockerfile and its ignore file let it in.

**Files.** `app/pdf/*`, `scripts/copy-pdf-assets.ts`, `package.json`, `vite.config.ts`, `deploy/docker/*`, `app/routes/statement.tsx`, `tests/fixtures/statements/*.pdf`, `tests/browser/pdf.spec.ts`, `tests/unit/highlight.test.ts`

**Tests to write first.** `highlight.test.ts`: a box on a plain page, on one rotated by 90 degrees, and on one with a shifted visible part. `pdf.spec.ts`: a page with text, with an embedded font, with a standard font, and scans in JPEG, JPEG 2000 and JBIG2, all without a violation of the policy; a file that contains a script and a link does nothing; a damaged file.

**Done when.** Those tests pass, `tests/server/browser-bundle.test.ts` finds no `quickjs` and no `pdf.sandbox`, and `tests/e2e/review.spec.ts` shows a highlight on both pages of `bank_c_card_eur.pdf`.

### 4.6 Reading a statement again
**Goal.** A statement that was read badly can be read again without losing the decisions that still hold.

**Build.** "Read again" with what it does: the items go away until it is read, decisions about unchanged items stay, and others have to be made anew. `POST /imports/{id}/reextract` with `expected_revision`. Afterwards the items marked as changed say so and why they need the person, and those that are no longer in the document are listed apart, with the decision they had. Not offered once a statement is recorded. A statement whose original is damaged says what to do.

**Files.** `app/routes/statement.read-again.tsx`, `app/routes/statement.tsx`, `tests/browser/read-again.spec.ts`

**Tests to write first.** `read-again.spec.ts`: the question, waiting, and the result with kept, changed and withdrawn items; `stale_revision`; `original_unavailable`; an unknown outcome that finds it queued.

**Done when.** `npm run test:browser -- read-again` passes.

---

## Stage 5 — Release

### 5.1 Phone and keyboard across all journeys
**Goal.** Each journey of the vision works from start to end at 360 px and with a keyboard alone, and not only each screen.

**Tab.** Phone.

**Build.**
- `tests/browser/journeys/`, one test for each of the six points of the [first release](vision.md#what-the-first-release-does), run four times: at 1280 px with the mouse, at 360 px with touch, with the keyboard alone, and in dark mode with reduced motion. The keyboard runs use no click.
- The same in Firefox and WebKit, in CI.
- What they find is fixed: where the focus goes, the order, what the bottom bar covers, the size of targets, text at 200 percent, long names.
- A table in `docs/testing.md` with each journey and its tests.

**Files.** `tests/browser/journeys/*`, `playwright.config.ts`, `docs/testing.md`, and what has to change

**Tests to write first.** The journeys. Each fails first for a reason that is a finding.

**Done when.** `npm run test:browser -- journeys` passes in three browsers.

### 5.2 Acceptance on the real system
**Goal.** The five measures of the vision are shown on the real system, also when parts of it restart.

**Build.**
- `tests/e2e/`, one file for each [measure](testing.md#where-each-measure-of-the-vision-is-tested): `first-day`, `why`, `record-statement`, `honest-numbers` and `isolation`, extended from what the stages left.
- `isolation`: a second person opens every kind of address that the first one has, and sends every kind of form with the first one's IDs. Nothing is found, and nothing changes. The browser's storage, cookies and all responses hold no token.
- `restarts`: portled-ui, portled-api, PostgreSQL, Keycloak and the object store are stopped and started one at a time, in the middle of a journey, portled-ui also in the middle of a save. Each time the screen says what the table of [failure behaviour](architecture.md#failure-behaviour) says, and nothing is lost or recorded twice.
- The record in `docs/handoff.md`: what was run, on which commits and images, with its result.

**Files.** `tests/e2e/*`, `docs/testing.md`, `docs/handoff.md`

**Tests to write first.** All of the above.

**Done when.** `scripts/e2e up && scripts/e2e test` passes, and the job `image` is green with these tests.

### 5.3 README, quickstart and handoff
**Goal.** Someone who has never seen Portled gets from two clones to a first total with the READMEs alone.

**Build.** `README.md`: what it is, with pictures of the demo portfolio, starting portled-api's stack and then this one, the client's secret, inviting a person, the first day, the demo portfolio, uploading a statement and why it waits without the extractor, upgrading, and running the checks. `docs/operations.md`: rotating the secret, a realm that is older than the client, what each failure looks like in the log. `docs/handoff.md`: what is verified, what isn't, and the known limits. The status table in `docs/README.md`.

**Files.** `README.md`, `docs/operations.md`, `docs/handoff.md`, `docs/README.md`, `docs/pictures/*`

**Tests to write first.** None: the dry run is the test.

**Done when.** A dry run from fresh clones of portled-api and portled-ui in an empty directory, following only the READMEs, ends with a person's first total. `docs/handoff.md` holds each command with its output.

---

## Stage 6 — After the release

### 6.1 The statement calendar (deferred)
**Goal.** A person sees which months of which account a statement confirms, and which are missing.

It is the first addition after the release, and needs a design of its own. It needs nothing new from portled-api: `GET /balance-snapshots` has every statement with its day and its difference, and `GET /imports` the period of each file.

**Done when.** Its own design says so.
