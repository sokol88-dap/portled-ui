# Build prompts

Ready-to-paste prompts for the [development plan](development-plan.md), one step at a time. They work in any tool of the [table in AGENTS.md](../AGENTS.md#tools).

The standing rules live in [AGENTS.md](../AGENTS.md), and the workflows in the skills. So a prompt names only the step, what to read, the skills it follows, and where the step is easy to get wrong.

- **`Read:`** has the exact sections. A bare number such as `docs/decisions/0003` means the ADR that begins with it. Documents of portled-api and of the system are in their own repositories, on `main`.
- **`Skills:`** names the skills that the step follows, on top of `implementing-steps`, `planning-work` and `reviewing-code`, which every step uses. They are opened before the first test. `scripts/check-skills.ts` fails on a prompt without this line, and on a skill that doesn't exist.
- **`Focus:`** names the traps.

## Before you start

1. Install Docker Desktop, Git, the GitHub CLI and Node.js 26. Sign in with `gh auth login`.
2. Merge the design pull requests in the order that the [roadmap](https://github.com/sokol88-dap/portled-platform/blob/main/docs/system/roadmap.md) gives.
3. After step 0.1 protect `main`: require pull requests and the status check `checks`, and after step 0.4 also `image`.

## The loop for each step

| # | What | How |
|---|---|---|
| 1 | A fresh session | One step for each session. |
| 2 | The step's prompt | From [Step prompts](#step-prompts). For **Plan first**, answer the plan. |
| 3 | The report | Each Done when item names the command that proved it. The report also says which skills were followed, and which one was wrong or silent. |
| 4 | A review | With `reviewing-code`, in a session that didn't write the code. Findings go back with [Fix review findings](#fix-review-findings). |
| 5 | Ship | [Ship the step](#ship-the-step) |
| 6 | Merge | A person or the factory merges when `CI` is green. |
| 7 | After the last step of a stage | [Stage gate](#stage-gate) |

## Session prompts

Replace `<N.M>`, `<title>` and `<N>`.

### Ship the step

```text
Ship step <N.M>, following verifying-work:
1. Check that the branch is s<NM>-<short-slug>, and rename it if it isn't.
2. Run scripts/checks. Stop if it fails.
3. Show me git status. Commit this step's changes with the message "Step <N.M>: <title>". In the body, list each Done when item and how it was proved. No AI attribution.
4. Push the branch and open a pull request with gh. Title: the commit subject. Body: what the step delivers, the Done when list with results, the skills followed and changed, decisions, follow-ups. No secret, real name or real institution, also not in pictures.
5. Give me the URL. Don't merge it.
```

### Fix review findings

```text
Fix these review findings for step <N.M>: <paste them, or say "all findings above">.
Follow reviewing-code, "Receiving a review". For each one write or extend a test that fails because of it, then fix the code. If a finding is wrong, say why with evidence and leave it alone. If a rule was missing in a skill, add it. Run scripts/checks and report what changed.
```

### Fix CI

```text
CI failed on the pull request for step <N.M>. Follow debugging-issues. Find the failing job with gh and read its log from the first failure. Reproduce it locally with the same command, fix the cause, run scripts/checks, then commit and push.
Don't skip, retry, weaken or delete a test, and don't raise a time limit. If only the job image fails, read the logs of both Compose projects first. If portled-api at the pinned commit is the cause, tell me and don't move the pin.
```

### Resume an unfinished step

```text
Step <N.M> was started in an earlier session and isn't finished. Follow implementing-steps. Compare git status and git diff with the step in docs/development-plan.md, open the skills that its prompt names, and tell me what is done and what is left. Then finish it.
```

### Stage gate

```text
Stage <N> is finished. Check it before I close it, following verifying-work:
1. On an up-to-date main, run scripts/checks and every Done when command of the stage's steps. From Stage 1 on, also the end-to-end tests. List each as pass or fail.
2. Walk through what a person can do after this stage, in the running system, at 1280 px and at 360 px. For Stages 0 and 1 use the readiness check and the first path.
3. Compare documents and skills with what was built. Fix what is wrong, and list the fixes. NOT_YET_BUILT is empty, or each entry names an open step.
4. Set the stage's row in docs/README.md to "Done" and update "Plan status" in docs/development-plan.md.
5. List what was moved to a later step.
Don't commit. I will use the ship prompt.
```

### Change a decision

```text
I want to change this decision: <the ADR or the rule> to <new choice>.
Follow writing-docs, and change no code yet:
1. Say whether it is critical by the definition in writing-docs. If it is, or if it touches the system's documents or the vision, stop and tell me who decides.
2. Write a new ADR that supersedes the old one. Never edit an accepted one. Update the table in docs/README.md, every document and every skill that depends on it.
3. List which merged code has to change, and propose a step for it with a new number.
Show me the diff.
```

### Take over a newer contract

```text
portled-api has a newer contract at commit <sha>. Follow docs/architecture.md#the-contract. Tell me what is new, which texts for reason codes it needs, and whether anything that this interface uses has changed. A change that breaks something isn't allowed in v1: report it and stop.
```

### Report a bug

```text
Bug: <what you did, what you expected, what happened, and the time from the error page>.
Follow debugging-issues. First write a test that shows it, in the lowest layer that can. Then fix the cause. Check whether a document or a skill describes it wrongly. Run scripts/checks.
```

## Step prompts

**Plan first** marks the steps where a wrong shape is expensive to undo. **Only a person can** lists what no agent does.

| Step | Plan first | Only a person can |
|---|---|---|
| 0.1 |  | Have Claude Code and Codex installed and signed in for the proof. Protect `main` afterwards. |
| 0.2 | yes |  |
| 0.3 | yes |  |
| 0.4 |  | Require the status check `image` afterwards. |
| 1.1 | yes |  |
| 1.2 | yes | After portled-api 5.2, on a stack that exists already: add the client `portled-ui` to the realm once, as portled-api's `docs/operations.md` says. Copy its secret from Keycloak into `.env`. Look at Keycloak's question when signing out. |
| 1.2.1 | yes |  |
| 1.3.1 |  | Sign in once with the device grant to load the demo portfolio into a stack of your own, if you want to look at it. |
| 2.1 | yes | Look at the screen with the demo portfolio. |
| 2.4.1 | yes |  |
| 3.3 | yes |  |
| 4.1.1 | yes | Read the text of the question about consent. |
| 4.2 | yes |  |
| 4.3 | yes |  |
| 4.4 | yes |  |
| 4.5 | yes |  |
| 5.2 |  | Read `docs/handoff.md`. |
| 5.3 |  | Follow the README as a newcomer. |

### Stage 0 — Foundation

#### 0.1 Agent skills, and the checks that guard them

```text
Implement step 0.1 (Agent skills, and the checks that guard them) from docs/development-plan.md.

Read: AGENTS.md whole, docs/README.md, docs/testing.md#layers, and all twelve files in .agents/skills/.

Skills: writing-docs, because the skills are what you check and correct; writing-typescript and writing-tests for the script and its tests, as far as they hold without a toolchain; verifying-work before you report.

Focus:
- There is no package.json and you add none. Node.js 26 runs a .ts file by removing its types, so use no enum, no namespace and no parameter property, and write imports with their .ts ending.
- The check reads the files and never runs what they name. Rule 5 looks at inline code and at bash blocks, not at prose. It must not trip over `scripts/e2e up`, `npm run test:browser -- assets`, a path with a placeholder, or a path that ends a sentence.
- Anchors follow GitHub's rules: lower case, punctuation removed, spaces to hyphens, a number for a repeated heading.
- NOT_YET_BUILT starts from what your own check reports as missing, not from the table in the plan. If the two differ, find out why. An entry whose name is built after Stage 0 means that the skill should link to a section of a document instead.
- scripts/checks and the hook are bash with set -euo pipefail and the executable bit in Git (git update-index --chmod=+x). They must work from any directory and in a worktree, where .git is a file.
- Look up the commit SHA of each action with gh api, and the digest of the actionlint image with docker buildx imagetools inspect. Never from memory.
- For the proof, use a mode that prints and ends. Codex can print the input that its model sees, skills included, without calling a model: codex debug prompt-input. If one of the tools isn't installed or not signed in, say so and leave its row at Documentation. Don't write Proven for what you haven't seen.
- Don't add .claude/agents or .codex/agents.
```

#### 0.2 Project skeleton and tooling

```text
Implement step 0.2 (Project skeleton and tooling) from docs/development-plan.md.

Read: docs/architecture.md#source-layout, docs/decisions/0001, 0003 and 0006, docs/testing.md#layers.

Skills: writing-typescript, writing-routes for the entry files and app/routes.ts, writing-tests, verifying-work.

Focus:
- Look up each version in the registry with npm view, and each option in the documentation of that version. TypeScript is 6.0.x: typescript-eslint takes nothing newer. Pick versions that are at least seven days old, as .npmrc demands.
- Start from the official template node-custom-server of remix-run/react-router-templates, and leave out compression, morgan, cross-env and Tailwind. In version 8 the SSR input is set under environments.ssr.build.rollupOptions, and there are no future.v8_ flags.
- react-router typegen has to run before tsc. The generated types need rootDirs in tsconfig.json.
- TypeScript 6 has types: [] by default, so name node and vite/client.
- One bundle for the server: server.ts starts what the build made and imports nothing from app/.server itself, or there would be two copies of its state.
- knip knows React Router and Vitest. Configure what it can't see by name, never by turning a rule off.
- scripts/checks starts with npm ci only after the skills check, which needs no packages.

Plan first: before writing code, show your plan (the files, the versions, and the lint rules with their messages) and wait for an OK.
```

#### 0.3 Configuration, logs, readiness and the gate

```text
Implement step 0.3 (Configuration, logs, readiness and the gate) from docs/development-plan.md.

Read: docs/architecture.md#the-gate, docs/architecture.md#response-headers, docs/architecture.md#loopback-only, docs/architecture.md#configuration, docs/architecture.md#logs, docs/decisions/0006.

Skills: calling-the-api for configuration and logs, writing-routes for the entry point, writing-tests for the new server layer, writing-typescript, reviewing-code with its part on security.

Focus:
- Node.js's fetch doesn't let you set Host. The tests use node:http.
- Headers are set before anything can refuse. A 400 and a 403 carry them too, and so do express.static's own 404 and its redirects. Turn those redirects off.
- Referrer-Policy is same-origin, and not no-referrer: with the latter the browser sends Origin: null with every form.
- Nothing for HTTPS or a proxy: no Strict-Transport-Security, no Secure cookies, no allowedActionOrigins. An https public URL stops the start.
- The looser policy for Vite hangs on import.meta.env.DEV in a file that Vite builds. In server.ts, which Node.js runs as it is, that value doesn't exist.
- Give Vite our HTTP server with server.ws.server. Otherwise it opens a port of its own, which the policy blocks.
- handleError must not log when the request was aborted, and must not log the error's message.
- The nonce goes to ServerRouter and to renderToPipeableStream. Check in the HTML that every inline script has it.
- The same Vitest file name may exist in two layers. The projects keep them apart.

Plan first: before writing code, show your plan (the order of the gate and how the tests start the server) and wait for an OK.
```

#### 0.4 Image, Compose project and the CI job image

```text
Implement step 0.4 (Image, Compose project and the CI job image) from docs/development-plan.md.

Read: docs/architecture.md#loopback-only, docs/architecture.md#configuration, docs/decisions/0001 and 0006, and the Dockerfile, the Compose file and the CI workflow of portled-api as a worked example.

Skills: writing-docs for docs/operations.md, writing-typescript for the health check, verifying-work.

Focus:
- The image runs server.ts directly. Check that everything it imports at run time is in dependencies and not in devDependencies: vite is only for development.
- The external network doesn't exist in CI and on a machine without portled-api. The job makes it, and docs/operations.md says what the error means.
- The hadolint image is for amd64 only, so pass --platform linux/amd64.
- The factory requires the job name image from now on. The job needs checks.
- docker compose down only for the project that you started. Never down --volumes on a project named portled.
```

#### 0.5 The text catalog, amounts and dates

```text
Implement step 0.5 (The text catalog, amounts and dates) from docs/development-plan.md.

Read: docs/architecture.md#amounts-and-dates, docs/architecture.md#today, docs/decisions/0003 and 0005.

Skills: writing-typescript with its part on amounts and dates, building-components with its part on text, writing-tests.

Focus:
- Everything on characters. If you want to call Number() in app/amounts/, the approach is wrong.
- Digits are ASCII. \d without the u flag is right in JavaScript, but check the test with Arabic digits.
- -0.00 has no minus sign.
- format doesn't know any currency. It gets the minor units or nothing. Don't ask Intl, and don't write a table.
- text() must fail to compile for a missing value, and for one too many.
- The rule against text in JSX must allow punctuation such as · and /, and must look at aria-label, title, alt and placeholder.
```

#### 0.5.1 Basic components, and colours for light and dark

```text
Implement step 0.5.1 (Basic components, and colours for light and dark) from docs/development-plan.md.

Read: docs/mockups/screens.html in a browser, docs/vision.md#how-it-looks-and-feels, docs/decisions/0004, docs/architecture.md#hidden-amounts, docs/testing.md#rules.

Skills: building-components throughout, writing-tests for the new browser layer, writing-docs because this step closes NOT_YET_BUILT.

Focus:
- Playwright's browsers aren't installed by npm ci, because install scripts are off. scripts/checks runs npx playwright install chromium, and CI adds --with-deps.
- The specimen route must be impossible in the build that ships: test the shipped build, not the setting.
- axe can't judge focus order or sense. checkScreen also walks through the page with Tab and compares what gets the focus with what is visible.
- React sets inline styles for nothing here. If the policy reports one, a component uses the style prop.
- Before you report, read all skills once more against what 0.2 to 0.5.1 built, and run every command they name. This is the last step of Stage 0: NOT_YET_BUILT has to be empty.
```

### Stage 1 — Signing in

#### 1.1 Types from the contract, and the stand-in for portled-api

```text
Implement step 1.1 (Types from the contract, and the stand-in for portled-api) from docs/development-plan.md.

Read: docs/decisions/0002, docs/architecture.md#the-contract, docs/testing.md#portled-api, and portled-api's docs/api.md#errors and #reason-codes.

Skills: calling-the-api, writing-typescript, writing-tests for the stand-in, building-components with its part on text for the reasons.

Focus:
- Copy the file with git show <commit>:docs/contracts/portled-api-v1.json from a fetched commit of portled-api's main. Never edit or reformat it, and keep Prettier away from it.
- First list the JSON Schema keywords that the file really uses, and support those. Everything else stops the script.
- How the contract lists its reason codes is portled-api's choice. Find it in the file. If there is no list, stop and report: don't collect codes from descriptions.
- Ajv needs its 2020-12 build for OpenAPI 3.1, and discriminator is no keyword of JSON Schema.
- The generated file has a header that says so, and knip and ESLint leave out what can't be used there.
- Write the reasons for people. validation_error is never shown alone, because its fields say more.

Plan first: before writing code, show your plan (the shape of the generated types with three real examples, and the interface of the stand-in) and wait for an OK.
```

#### 1.1.1 The API client

```text
Implement step 1.1.1 (The API client) from docs/development-plan.md.

Read: docs/architecture.md#calls-to-portled-api, docs/architecture.md#refusals, and the contracts of the system, sections Failures and Refusals.

Skills: calling-the-api throughout, writing-typescript with its part on errors, writing-tests.

Focus:
- Use fetch and Agent of the package undici, both. An agent of the package given to Node.js's own fetch may not fit.
- connectTimeout is an option of the agent, and the limit in all is an AbortSignal. For a change tell apart which of them ended the call: one means that nothing was sent, the other that nobody knows. For a read both mean unreachable.
- The cause of a fetch error is in error.cause, and may be an AggregateError when a name has several addresses.
- An idle connection that the other side has closed gives ECONNRESET on a request that was sent. For a change that is unknown.
- Read the body of every answer, also of a refusal, or the connection isn't given back.
```

#### 1.2 Signing in and signing out

```text
Implement step 1.2 (Signing in and signing out) from docs/development-plan.md.

Read: docs/architecture.md#sessions, docs/architecture.md#cookies, docs/architecture.md#response-headers, docs/testing.md#keycloak, system ADR-0002, and the client's section in the system's contracts.

Skills: calling-the-api with its part on tokens and sessions, writing-routes for the layout and its middleware, writing-tests, reviewing-code with its part on security before you report.

Focus:
- Give discovery() the public issuer and a customFetch. If you pass the internal address, or one with /.well-known/ in it, the check of the issuer is gone or fails.
- openid-client checks state, nonce and PKCE only if you hand it the expected values. Hand it all three.
- The callback's URL for authorizationCodeGrant is the public URL with the query of the request, and not the Host that the server sees.
- The cookie must be there on the way back from Keycloak, which is a navigation from another site: SameSite=Lax, not Strict.
- Signing out: tokenRevocation of openid-client, then the end-session endpoint without an id_token_hint, which would put a token into an address. After the revocation Keycloak has no session left and asks nothing, unless another application shares it.
- The drafts go when the button is pressed and before the request leaves. A person may close the tab on Keycloak's page.
- Ask whether Keycloak answers before you send the browser there, each time and for both ways. The kept configuration says nothing about now. tokenRevocation takes no limit of its own, so bound the wait to two seconds and let the request end behind it.
- The discovery document names the revocation endpoint at the public address, like the end-session endpoint and unlike the token endpoint. The server reaches it only through your customFetch.
- Pass enableNonRepudiationChecks beside allowInsecureRequests. Without TLS the signature is all that proves the ID token.
- Nothing renews a token before step 1.2.1. A session simply ends with its access token.
- Middleware doesn't run for a 404. Look at that page with a signed-in browser too.
- The name comes from the ID token's profile claims and can be missing. Then say nothing instead of undefined.

Plan first: before writing code, show your plan (the modules in app/.server/identity/, the life of a sign-in and of a session, and the list of tests) and wait for an OK.
```

#### 1.2.1 Renewing a session, and what ends it

```text
Implement step 1.2.1 (Renewing a session, and what ends it) from docs/development-plan.md.

Read: docs/architecture.md#renewing, docs/architecture.md#ending.

Skills: calling-the-api with its part on tokens and sessions, writing-tests with its rule on two things at once, debugging-issues if a race shows up.

Focus:
- The promise that everyone waits for must be stored before the first await.
- Signing out deletes the session first. A renewal that is still running must not bring it back, and its new refresh token is the one to revoke.
- A request that came in while a renewal runs takes the new token, not the one it read before.
- If the renewal fails for the one, it fails for all who wait, and the next request may start a new one only where the table allows it.
- The browser going away must not cancel a renewal that others wait for.
- Lost and unreachable differ by whether the request was sent. Test both with the stand-in: a port where nothing listens, and a connection that closes after the request.
- Count renewals at the stand-in. A test that only looks at the pages passes with twenty renewals too.

Plan first: before writing code, show your plan (the states of a session and what moves it from one to the next) and wait for an OK.
```

#### 1.3 The frame, and a plain list of holdings

```text
Implement step 1.3 (The frame, and a plain list of holdings) from docs/development-plan.md.

Read: docs/architecture.md#the-chosen-date-and-currency, docs/architecture.md#today, docs/architecture.md#hidden-amounts, docs/architecture.md#what-a-page-may-ask-for, and portled-api's docs/api.md on GET /positions.

Skills: building-components, writing-routes with its part on links and the address, writing-tests.

Focus:
- Hidden amounts must be hidden in the HTML of the server. Test the response with JavaScript off, not the page after hydration.
- The browser's local day is known only after hydration. The first rendering is the same on both sides.
- An amount is null for a holding whose history hasn't begun. That is not zero.
- Minor units aren't known before step 2.1. 700 GEL is right here.
- The bottom bar on a phone must not cover the focused element.
- The button for hiding amounts keeps the page, its address and its scroll position.
```

#### 1.3.1 End to end on the real system, and a portfolio to look at

```text
Implement step 1.3.1 (End to end on the real system, and a portfolio to look at) from docs/development-plan.md.

Read: docs/testing.md#end-to-end, portled-api's docs/testing.md#end-to-end-tests-with-keycloak with its part on running beside a stack, and its docs/operations.md on the first run and inviting a person.

Skills: writing-tests, verifying-work, calling-the-api for the script that loads the portfolio, writing-docs for docs/operations.md.

Focus:
- scripts/e2e never deletes a directory. It keeps .e2e/portled-api and moves it to the pinned commit with git fetch and git checkout.
- down runs docker compose down --volumes only with the two project names written out in the script.
- Ports, network and image tags must not touch a stack that is running. Look at docker compose config of both projects before anything starts: neither may name portled-link. Then try it beside a running stack.
- KEYCLOAK_PUBLIC_URL, PORTLED_PUBLIC_URL and PORTLED_UI_PUBLIC_URL carry the ports of the test. The realm is imported once, with the address it then has.
- Approve the device code of load-demo.ts in a browser context of its own. portled-cli joins the Keycloak session of the browser that approves it, and signing out would then ask a question.
- Keycloak needs a minute for its first start. Wait with docker compose up --wait and its health check, and not with a pause.
- Secrets go into files that only the user can read, and are masked in CI.
- The demo portfolio's numbers are those of the mockups. Check them on the screen.
```

### Stage 2 — Seeing and asking why

#### 2.1 The assets screen

```text
Implement step 2.1 (The assets screen) from docs/development-plan.md.

Read: docs/mockups/screens.html (Assets, Phone), docs/architecture.md#what-a-page-may-ask-for, docs/architecture.md#amounts-and-dates, and portled-api's docs/api.md on the portfolio summary, balance snapshots, currencies and countries.

Skills: building-components with its part on how well a number is known, writing-routes for loaders and the address, calling-the-api, writing-tests.

Focus:
- holdings=true gives everything about a holding in one answer. If you are about to call GET /positions for this screen, stop.
- Every figure is the API's. Values are rounded one by one, so rows may miss a group's total by a few cents. The note says so, and nothing is adjusted.
- A holding of nothing can have a group_key that groups doesn't have.
- The lists of currencies and countries are kept once for the whole server and not for each person. One question at a time, and a failure isn't kept. Ask with the token of whoever needs them first.
- minor_units is null for some, such as gold. That means no padding, and isn't 0.
- The latest statement and the difference come with the holding. Don't ask for the balances, and don't look for the latest one yourself.
- The difference belongs to the statement's own day. A statement of 30 September that matches says nothing about 31 October, so write the day.
- coverage complete doesn't mean that everything is known: a holding with an unanchored history has a value too.
- Don't sort by value.

Plan first: before writing code, show your plan (what each figure on the screen comes from, call by call) and wait for an OK.
```

#### 2.2 The account page

```text
Implement step 2.2 (The account page) from docs/development-plan.md.

Read: docs/mockups/screens.html (Account), and portled-api's docs/api.md on operations, balance snapshots and accounts, with docs/accounting.md#snapshot-mode.

Skills: building-components, writing-routes, calling-the-api for paging, writing-tests.

Focus:
- Never subtract. The difference comes with the holding of the summary, with its sign.
- The openings come from another answer and stand among the operations by their day. Write the rule for the pages as one function with its own unit test: a page's own last day, and the last day of the page before it from the address.
- The list of an account leaves out voided operations unless you ask for them. Ask. The contract has the parameter since portled-api 5.4.
- An operation has legs at other accounts too. Show the ones here, and name the other side.
- A fee is a leg of its own with its own day.
- Deposit terms depend on the day: pass as_of to GET /accounts/{id}.
- A voided operation has no legs. Show it with its type and its day, and don't fail on the empty list of legs.
```

#### 2.3 Why this number: operations, revisions and evidence

```text
Implement step 2.3 (Why this number: operations, revisions and evidence) from docs/development-plan.md.

Read: docs/mockups/screens.html (Assets, right side), docs/vision.md#how-we-know-it-works, and portled-api's docs/accounting.md#ledger-mode and docs/api.md on operations.

Skills: building-components with its part on text from a document, writing-routes for the nested route and revalidation, writing-tests.

Focus:
- The list of operations has no evidence. It comes with GET /operations/{id}, for the one that was opened. Don't ask for each row.
- occurred_on is the day of the earliest leg. An operation can be before the chosen date while its leg here is after it.
- The assets screen stays as it is while the panel beside it changes: shouldRevalidate looks at what changed, and returns the default otherwise.
- The related operation and asset are in facts, since portled-api 5.5.2. Don't read a payload for them. Of an older revision show only what can be named.
- A total has no operations of its own. It leads to its holdings since step 2.1.
- On a phone the panel is a page of its own, and Back leads to the same place in the list.
```

#### 2.3.1 The original file

```text
Implement step 2.3.1 (The original file) from docs/development-plan.md.

Read: docs/architecture.md#files, and portled-api's docs/api.md on GET /imports/{id}/file.

Skills: calling-the-api with its part on files, writing-routes for resource routes, writing-tests.

Focus:
- A Link would fetch the file as data. Use a plain a.
- Headers of the API aren't passed on as they are. Set each one.
- The API checks the whole file before its first byte, so that byte may take 30 seconds.
- When the stream breaks off, destroy the response. Ending it cleanly would leave a short file that looks whole.
```

#### 2.4 Rates and prices: what is missing and what is in use

```text
Implement step 2.4 (Rates and prices: what is missing and what is in use) from docs/development-plan.md.

Read: docs/mockups/screens.html (Rates and first day), and portled-api's docs/accounting.md#valuation-and-report-currency.

Skills: building-components, writing-routes, writing-tests.

Focus:
- A quote is the price of one unit of asset_id in quote_currency. Write the sentence from these two and never turn a number round.
- With missing_fx_rate for a share, the currency without a rate isn't the display currency. The holding's key in the grouping by currency names it.
- The age in days counts from the quote's day to the chosen day, and not to today.
```

#### 2.4.1 Entering a rate or a price, and forms that keep what was typed

```text
Implement step 2.4.1 (Entering a rate or a price, and forms that keep what was typed) from docs/development-plan.md.

Read: docs/decisions/0008, docs/architecture.md#forms, docs/architecture.md#refusals, and portled-api's docs/api.md on quotes.

Skills: building-forms throughout: this step builds what the skill describes, so correct the skill where the two differ. Also building-components, writing-routes for actions, writing-tests.

Focus:
- Every later form is built from these parts. Try the design against an exchange with two fees before you settle it.
- One submission at a time has to hold in the event itself, with a ref. State arrives a rendering later, after the second click.
- Write the mark into sessionStorage in the submit event, before the request starts. It is synchronous there. Clear it only for the version that the answer is about.
- When portled-ui restarts, the fetch of the action fails, and React Router shows the error page instead of the form. It has to lead back to the form, and the draft does the rest.
- The draft is read after hydration, so the first rendering is an empty form. Don't let a person type before the draft is there.
- Without a session the middleware sends the browser to sign in. That is no answer about the version: leave the mark. The draft must have been written before the request left.
- The action never redirects after a success. It returns saved with the address, and Form clears the draft and then navigates with replace. The other way round the draft would outlive the save.
- After a 4xx answer the loaders don't run again. The answer to an unknown outcome has to carry what the action found.
- Swapping the direction swaps what is priced and in what. The number is typed anew: its inverse would be a calculation.
- How a request names a currency that has no asset yet is in the contract since portled-api 5.5.1. Use that way for every currency, and not only for new ones.

Plan first: before writing code, show your plan (the types of app/forms/, and the life of a draft through a reload, a sign-in and a restart) and wait for an OK.
```

#### 2.4.2 Updating all rates and prices at once

```text
Implement step 2.4.2 (Updating all rates and prices at once) from docs/development-plan.md.

Read: docs/mockups/screens.html (Rates and first day), docs/decisions/0008, and portled-api's docs/api.md on quotes.

Skills: building-forms with its part on changes without a key, building-components for the table at 360 px, writing-tests.

Focus:
- Rows are sent one after the other, not at once. If the session ends in the middle, the rest waits in the draft.
- Which rows are saved belongs into the draft, or a reload would send them again.
- The last value stands beside the field and never in it: a rate that wasn't looked up must not be saved with today's date.
- Keep the direction in which the quote is in use. Don't turn a number round.
- Step 3.2 uses the same rows for balances. Build them for both, and nothing more.
```

### Stage 3 — Recording by hand

#### 3.1 Settings and institutions

```text
Implement step 3.1 (Settings and institutions) from docs/development-plan.md.

Read: docs/mockups/screens.html (Rates and first day), and portled-api's docs/api.md on settings and institutions.

Skills: building-forms for forms without a key, building-components for long lists, calling-the-api, writing-tests.

Focus:
- The lists of currencies and countries are there since step 2.1. Use them.
- PATCH sends only what changed. null is refused, so an empty choice isn't sent.
- Show the display currency and the consent, and none of the other settings.
- Consent is one switch here and the question in 4.1.1. Both use one text.
```

#### 3.1.1 Accounts: opening, changing and closing one

```text
Implement step 3.1.1 (Accounts: opening, changing and closing one) from docs/development-plan.md.

Read: portled-api's docs/api.md on accounts, and docs/accounting.md#opening-day and #closing-day.

Skills: building-forms, building-components, writing-tests.

Focus:
- Which kinds need an institution is the API's rule. Mark the field as the kind suggests, and still show missing if the API says so.
- tracking_mode and allow_negative can't be changed later. Say so where they are chosen. currencies can't either, but it limits nothing: other currencies can be recorded.
- Closing isn't deleting, and can't be undone: the day can be corrected, but not removed.
```

#### 3.2 Balances

```text
Implement step 3.2 (Balances) from docs/development-plan.md.

Read: docs/mockups/screens.html (Account), and portled-api's docs/accounting.md#ledger-mode, #recording-snapshots and #adopting-an-earlier-opening-backfill.

Skills: building-forms, with its part on changes without a key, building-components, writing-tests.

Focus:
- Several balances are several requests. Use Rows of step 2.4.2, and don't write a second kind.
- POST /balance-snapshots has no key. After an unknown outcome look for the same account, asset, day, purpose and quantity.
- Opening and statement look alike to a person. The words say what follows from each.
- The balance at the start of a day is the balance at the end of the day before. The form asks for the end of a day, and says so.
```

#### 3.2.1 The first day

```text
Implement step 3.2.1 (The first day) from docs/development-plan.md.

Read: docs/mockups/screens.html (Rates and first day, right side), docs/vision.md#how-we-know-it-works.

Skills: building-components with its part on text, writing-routes, writing-tests for the journey.

Focus:
- No state of our own: what is done follows from what the API returns, also in another browser.
- A new owner already has USD as display currency. The step shows it and lets them change it. It can't know whether they chose it.
- The test may only do what the screen says. If it needs to know more, the screen is wrong.
```

#### 3.2.2 Balances: findings left open by review

```text
Implement step 3.2.2 (Balances: findings left open by review) from docs/development-plan.md.

Read: docs/architecture.md#forms and #a-page-with-several-requests, docs/testing.md#portled-api, and portled-api's docs/accounting.md#recording-snapshots.

Skills: building-forms, with its part on changes without a key, writing-tests, building-components for the words of an unknown value.

Focus:
The last review of step 3.2 confirmed these three findings and left them open. File names and line numbers are as step 3.2 left them.

1. Critical: formatting an amount can record a balance twice (app/forms/rows.tsx:328, app/forms/row-values.ts:171).
   - Fault: after a lost response, saysStill compares raw strings.
   - Repro: the ledger confirms a statement of 700 GEL. Change the field to "7 00". "Save again anyway" goes away, and Enter sends a second POST with an identical body. "700.00" can be sent again too.
   - It breaks the rule of building-forms for changes without a key.
   - Expected fix: when checking marked rows, compare valid amounts by decimal value, and keep the present comparison for the other fields. An amount can be below zero where the form takes signed amounts.
   - Tests: a browser regression test for edits that change the formatting alone. It counts the POSTs.
   - Context: saysStill is shared with /rates/update, and Form compares raw strings with areSame (app/forms/form.tsx:353). Check both.

2. Important: the success test of a starting point uses an impossible state of the ledger (tests/browser/balances.spec.ts:239).
   - Fault: the default fixture (line 179) already has an active GEL opening.
   - Repro: the test submits another GEL opening without adopt_as_opening or supersedes_id and expects success. The API answers 409 opening_exists.
   - Expected fix: start this test without the GEL opening, so that it exercises a genuine first starting point.
   - Tests: this test, on the corrected fixture. Don't weaken what it asserts.

3. Minor: an unknown purpose is described as a statement (app/forms/balance-fields.tsx, BalanceSentence).
   - Fault: SnapshotPurpose accepts future values, but every value other than "opening" gets the sentence of a statement.
   - Repro: a recorded balance with a purpose that Portled doesn't know says "by a statement".
   - Expected fix: a neutral fallback for an unknown purpose, as building-components requires.
   - Tests: a balance with an unknown purpose. The stand-in checks an answer against the contract, so send this one with `sends`.
```

#### 3.3 Adding an operation: money in and money out

```text
Implement step 3.3 (Adding an operation: money in and money out) from docs/development-plan.md.

Read: docs/mockups/screens.html (Add), docs/decisions/0008, and portled-api's docs/accounting.md#operation-variants, #idempotency and #invariants.

Skills: building-forms with its part on the key, writing-tests, building-components.

Focus:
- Read the case in ADR-0008 before you write the key. A new key for corrected content is the mistake to avoid.
- idempotency_key_reused names no record. The marked versions tell which it was: send the others again with the same key, and only after that 409.
- A form that opens with a mark sends the newest marked version, and not the oldest: if nothing was saved, the oldest would record what the person has corrected since.
- A marked version is the form's values, and goes through the same toBody. Test that it gives the same bytes after a reload.
- The shortfall names a day that can be years after the entry. Say that day, and link to the account on it.
- The day before is a calendar calculation: dayBefore, never a Date.
- The kinds that don't exist yet aren't offered. Each later step adds its own.
- After a sign-in the form finishes a marked save by itself. Say so on the screen before and after it, and only then show the result.
- An entry dated after the chosen date is saved and not seen. The message says so.

Plan first: before writing code, show your plan (how the kinds share one route, and what the form does with each answer) and wait for an OK.
```

#### 3.3.1 Transfers

```text
Implement step 3.3.1 (Transfers) from docs/development-plan.md.

Read: portled-api's docs/accounting.md#transfers-and-transit, and docs/api.md on corrections.

Skills: building-forms, with rows as lists in the names, writing-tests.

Focus:
- Fees are fees.0.quantity and so on. Taking out a row in the middle moves the ones after it, and their refusals.
- No received_on means still on its way, and isn't the same as the same day.
- facts has the type of an answer and replace that of a request. One function passes the one on as the other.
- It has arrived is a correction. replace is facts as they came, plus received_on, with expected_revision and a key. Its reason is filled in and can be changed.
- The receiving account of a transfer on its way has no leg yet. Take it from the position's transit holder.
```

#### 3.3.2 Intermittent browser failures

```text
Implement step 3.3.2 (Intermittent browser failures) from docs/development-plan.md.

Read: docs/testing.md#the-browser-layer, #keycloak and #portled-api, and docs/architecture.md#when-a-sign-in-fails and #calls-to-portled-api.

Skills: debugging-issues, writing-tests, calling-the-api, verifying-work.

Focus:

Important. The first account tests intermittently fail at sign-in or while loading the ledger after sign-in.
- In the original unfiltered gate, three cold tests at account.spec.ts lines 117, 170, and 199 returned simultaneous callback 503s after about 5.03 seconds. Chromium reported 614 of 617 passing.
- In the unfiltered diagnostic gate, lines 199 and 170 returned simultaneous sign-in 503s after about 2.04 seconds. Chromium reported 615 of 617 passing.
- In the latest follow-up gate, line 170 completed the callback with 302 in 18 ms. Discovery, token exchange, and signing-key responses each finished in under 3 ms. The account page then returned 503 after 5,033 ms and showed “The ledger can't be reached.” The maximum worker event-loop delay was about 27.7 ms. Chromium reported 616 of 617 passing.
- Reproduce under the normal unfiltered ./scripts/checks gate from a cold start, using four Chromium workers and zero retries. Focused runs have passed while the gate intermittently fails.
- Use safe phase timings to determine where each request stopped making progress. Identify any shared cause from evidence. Record phase names and elapsed times without URLs, request contents, secrets, or private data. Make the smallest fix supported by the findings. Keep the existing assertions, time limits, zero retries, and normal suite parallelism.
- Add a failing regression for each confirmed cause, verify under normal four-worker load, and run the complete unfiltered gate. Passing reruns alone leave the finding open.
```

#### 3.3.3 Transfers: findings left open by review

```text
Implement step 3.3.3 (Transfers: findings left open by review) from docs/development-plan.md.

Read: docs/architecture.md#a-form-with-a-key and #adding-an-operation, docs/testing.md#the-browser-layer, and docs/decisions/0008-forms-keep-their-key-and-their-text.md.

Skills: building-forms, building-components, writing-routes, writing-tests, verifying-work.

Focus:

1. Important. A reload offers Save for a stale arrival draft (app/routes/operation.arrived.tsx:130–162).
   - Open a pending transfer at revision 1 for 4.125 units. Change it in another tab to pending revision 2 for 9.5 units. After a stale refusal, reload. The screen shows 9.5 and enables Save, but the request still carries 4.125 and expected_revision 1, so it is refused again.
   - Compare the restored draft's revision with the loader's revision. Keep a stale draft closed for Save and offer an explicit action to apply its retained receipt date and reason to the latest pending revision. Build that correction from the latest revision and its facts. Preserve automatic replay of outstanding marks with the original body and key.
   - Add browser regressions for reload after a stale refusal, explicit application, the revision and facts in the correction request, and replay of an outstanding mark.

2. Minor. Switching kinds brings back a currency after the person cleared the asset (app/routes/operation.new.tsx:141–158).
   - Select GEL in Money in, switch to Transfer, clear the asset, and switch back to Money in. GEL reappears.
   - Clear the retained cash currency when the person explicitly clears the transfer asset.
   - Add a browser regression for that transition. The Money in asset choice remains empty.
```

#### 3.4 Exchange

```text
Implement step 3.4 (Exchange) from docs/development-plan.md.

Read: docs/mockups/screens.html (Add), and the row for fx in portled-api's docs/accounting.md#operation-variants.

Skills: building-forms, writing-tests.

Focus:
- Either side can be a currency that the person has never used. The contract says how the request names it, since portled-api 5.5.1. The end-to-end test proves it.
- Paths are debit.amount and credit.booked_on.
- Don't show a rate, not even as a hint.
```

#### 3.4.1 Income, fees and tax

```text
Implement step 3.4.1 (Income, fees and tax) from docs/development-plan.md.

Read: portled-api's docs/accounting.md#operation-variants and #related-operations.

Skills: building-forms, building-components with its part on text, writing-tests.

Focus:
- The net amount is posted once. The parts are information, and the form must not add them up or compare them.
- A withheld tax that the statement books on a line of its own is an operation of its own, linked to the dividend. The form says when to use which.
```

#### 3.4.2 Income, fees and tax: findings left open by review

```text
Implement step 3.4.2 (Income, fees and tax: findings left open by review) from docs/development-plan.md.

Read: docs/architecture.md#adding-an-operation and #hidden-amounts, and docs/testing.md#the-browser-layer.

Skills: building-forms, building-components, writing-tests, verifying-work.

Focus:

1. Important. A restored fee or tax draft can submit a link the person cannot identify (app/forms/operations/charge.tsx:287-292).
   - Repro: Select a dividend on a fee or withheld tax form, then reload when the account's latest-operations list is empty. The screen shows "No recent operations found" alongside "Selected operation", while Save still sends the original related_operation_id.
   - Expected fix: Display the stored operation type, date, unit, amount (respecting hidden amounts), and distinguishing ID in the fallback option.
   - Tests: Add a browser regression test for this restored state, including with amounts hidden.

2. Important. The asynchronous lookup failure and empty-result messages are outside a live region, contrary to building-components (app/forms/operations/charge.tsx:192-199,284).
   - Repro: A 503 on /operations/latest shows the unavailable hint with no live-region ancestor.
   - Expected fix: Keep a <Message tone="note"> mounted and announce lookup failure and empty-result messages there.
   - Tests: Verify in browser tests that the failure and empty-result notices are announced inside a live region.
```

#### 3.5 The catalog of assets

```text
Implement step 3.5 (The catalog of assets) from docs/development-plan.md.

Read: portled-api's docs/api.md#assets.

Skills: building-forms, building-components, writing-tests.

Focus:
- The path of a refusal inside an identifier names the scheme: identifiers.0.ticker.exchange. The field's name has to match that.
- PATCH with identifiers replaces all of them. Send the whole list.
- Fiat assets aren't made or changed here.
- Adding an asset out of another form is a navigation. The draft brings the person back to what they typed.
```

#### 3.5.1 Buying, selling and lots

```text
Implement step 3.5.1 (Buying, selling and lots) from docs/development-plan.md.

Read: portled-api's docs/accounting.md#lots-and-cost-lineage, and docs/api.md on GET /lots.

Skills: building-forms, building-components for the table of lots, writing-tests.

Focus:
- Never suggest an order such as first in, first out. The choice matters for tax.
- The entry without a lot can be below zero: units that left without their lots named. Say that in words.
- trade_currency for a buy, currency for a sale: the API names them differently.
- Whether the chosen lots cover the sale is the API's to say. Don't show a remainder.
```

#### 3.5.2 The catalog of assets: findings left open by review

```text
Implement step 3.5.2 (The catalog of assets: findings left open by review) from docs/development-plan.md.

Read: docs/architecture.md#the-asset-catalog, docs/testing.md#the-browser-layer, and portled-api's docs/api.md#assets.

Skills: building-forms, writing-routes, writing-typescript, writing-tests, verifying-work.

Focus:

1. Critical. A trailing space can overwrite a concurrent asset rename (app/forms/asset-values.ts:272).
   - Repro: Add a trailing space to "Example Share" in the edit form. Rename the asset to "Updated elsewhere" in another tab, then edit the ISIN and save in the first tab. changedIn compares raw names, and PATCH trims the name afterward. The request sends "Example Share" and overwrites the newer name.
   - Expected fix: Compare normalized asset names consistently across the draft, the original values and marked versions. Use the same normalization for the submitted name.
   - Tests: Add a two-tab browser regression that asserts the PATCH contains only identifiers and the asset still has the name "Updated elsewhere".

2. Important. The primary recovery action loses the confirmed asset selection (app/forms/form.tsx:826).
   - Repro: Open a partially filled transfer with an asset already selected. Register a different asset, lose the registration response, and let the lookup confirm the new asset. Click "It is saved, go back" and reload the transfer. The previous asset remains because the return address lacks the selection token.
   - Expected fix: Give the confirmed version a return address carrying the matching registered asset and the pending registration token. Use that destination for "It is saved, go back".
   - Tests: Use the primary recovery button in a browser regression. Verify the new asset is selected on return and both the selection and the other draft fields survive reload.
```

#### 3.5.3 Buying, selling and lots: findings left open by review

```text
Implement step 3.5.3 (Buying, selling and lots: findings left open by review) from docs/development-plan.md.

Read: docs/architecture.md#source-layout, docs/testing.md#the-browser-layer, and .agents/skills/building-components/SKILL.md.

Skills: building-components, building-forms, writing-routes, writing-tests, writing-docs, verifying-work.

Focus:

1. Important. Interactive links fall below 24 px / 44 px target size (app/routes/asset.lots.tsx:102-200, app/routes/asset.lots.module.css:9-12, app/routes/assets.detail.tsx:67-79).
   - Repro: At 360 px, "Back to asset", holder/lot links, "First page"/"Next page", and "View lots" beside "Edit asset" render as inline <a> (~20 px desktop / ~23 px at 360 px) without min-height: var(--target); .pages omits flex-wrap: wrap; "Edit asset" and "View lots" are separated by one space.
   - Expected fix: Style links in asset.lots.module.css with display: inline-flex; align-items: center; min-height: var(--target) (wrapping multi-node text in a span with overflow-wrap: anywhere) and add flex-wrap: wrap to .pages. Render "View lots" in assets.detail.tsx as a <LinkButton> or min-height: var(--target) link in a flex-wrap gap container matching account.module.css.
   - Tests: Assert link heights >= 44 px at 360 px (and >= 24 px at 1280 px) on /assets/:assetId/lots and /assets/:assetId in tests/browser/trades.spec.ts.

2. Minor. Lots do not load automatically after an interrupted save settles into an editable refusal or unknown state (app/forms/LotRows.tsx:221-232).
   - Repro: Reload sell/transfer with a pending mark; OpenedForm mounts readOnly so LotRows skips loading; when replay settles into refusal/unknown and readOnly becomes false, LotRows does not fetch GET /lots until manual click.
   - Expected fix: Include readOnly in useEffect deps and return early in loadForSelection when answer !== null.
   - Tests: Browser test in tests/browser/trades.spec.ts for reload with a pending mark settling to refusal, verifying lots load automatically.

3. Minor. Failed manual lot reload leaves isPressedRef set and steals focus on a later account/asset change (app/forms/LotRows.tsx:251-285).
   - Repro: Press "Show lots for this day" while GET /lots returns 503; then change account/asset select; when automatic load succeeds, focus moves out of the select into the lot input/fieldset.
   - Expected fix: Reset isPressedRef.current = false in loadForSelection and when answer !== null && loaded === null.
   - Tests: Browser test in tests/browser/trades.spec.ts verifying focus stays on the select after a failed manual reload and select change.

4. Minor. Docs/skills omit operation.lots.ts and LotRows.tsx (docs/architecture.md:44, .agents/skills/writing-routes/SKILL.md:24-25).
   - Repro: docs/architecture.md and .agents/skills/writing-routes/SKILL.md list operation.held.ts and operation.latest.ts but omit operation.lots.ts and LotRows.tsx.
   - Expected fix: Add operation.lots.ts to docs/architecture.md:44 and app/forms/LotRows.tsx + app/routes/operation.lots.ts to .agents/skills/writing-routes/SKILL.md:24-25.
   - Tests: node scripts/check-skills.ts.
```

#### 3.6 Blocked units

```text
Implement step 3.6 (Blocked units) from docs/development-plan.md.

Read: the rows for restrict and release in portled-api's docs/accounting.md#operation-variants, and #availability.

Skills: building-forms, writing-tests.

Focus:
- The API's field evidence is the person's own words. Don't call it evidence on the screen: there it means excerpts of a statement.
- A pension or a locked deposit is restricted by its kind or its terms, and not by these operations. The form says so for such an account.
```

#### 3.6.1 Deposit terms

```text
Implement step 3.6.1 (Deposit terms) from docs/development-plan.md.

Read: docs/mockups/screens.html (Assets), and portled-api's docs/api.md#deposit-terms.

Skills: building-forms, building-components, writing-tests.

Focus:
- null means that the contract doesn't say. It is a third choice beside yes and no.
- A version for the same day replaces everything, expected payments included. Start from what is there.
- Rates have at most 4 digits before the point and 8 after it, and come back with all 8. format handles them like other decimals, without a currency.
```

#### 3.7 Corrections and voids

```text
Implement step 3.7 (Corrections and voids) from docs/development-plan.md.

Read: docs/mockups/screens.html (Account, right side), and portled-api's docs/accounting.md#corrections and docs/api.md on GET /operations/{id}.

Skills: building-forms with its part on the key and on refusals, building-components for the dialog, writing-tests.

Focus:
- facts is the operation in the form of replace, since portled-api 5.5.2. Take them as they come. If you are about to read a revision's payload, stop: its names differ.
- A correction replaces the whole operation. A field that the form doesn't show, such as related_asset_id, would be lost. Send back everything that was there.
- stale_revision never sends again by itself. The person sees both versions and decides.
- Lots that the ledger found by itself aren't the person's. The legs show them, with the basis single_candidate. The facts don't name them, so don't add them.
- A voided operation has facts too: those it stated last. Its status says that they don't count.
```

### Stage 4 — Statements

#### 4.1 The list of statements and where each one stands

```text
Implement step 4.1 (The list of statements and where each one stands) from docs/development-plan.md.

Read: docs/mockups/screens.html (Statements), docs/architecture.md#waiting-for-an-import, and portled-api's docs/import-pipeline.md#stages.

Skills: building-components with live regions, writing-routes with its part on revalidation, writing-tests with the clock, calling-the-api.

Focus:
- The page of one statement and the upload don't exist yet. Say what a person can do in words, and add no dead link.
- queued can last for months. Don't call it a problem, and don't guess at the extractor.
- document.visibilityState, and not focus: a visible window without focus still counts.
- useRevalidator runs all loaders of the page. Only the ones that show imports are needed.
- item_counts is null until the file has been read, and so may be period or one of its ends. accounts is what the document names, and account_id in it is the person's, or null.
- Newest first is order=desc. A cursor belongs to its order: the other's gets 422 invalid_cursor, so don't keep one in an address without its order.
```

#### 4.1.1 Uploading, and the question about consent

```text
Implement step 4.1.1 (Uploading, and the question about consent) from docs/development-plan.md.

Read: docs/mockups/screens.html (Statements), docs/architecture.md#files, and portled-api's docs/import-pipeline.md#intake-and-object-storage and #cloud-processing-consent.

Skills: calling-the-api with its part on files, building-forms with its part on the key, building-components for the dropping, writing-tests.

Focus:
- The controlled extractor is run through scripts/e2e read, for the one project portled-e2e. A file that isn't among portled-api's made-up statements waits for ever there, and the command ends with 3.
- Never call request.formData(). The body goes on as it came, so the form may hold file, account_id and language and nothing else. The API refuses any other field, and an empty account_id or language too. Disable an empty field when the form is sent, and it stays out of the body.
- The key and the person go in the query of our own URL. The log doesn't show it.
- fetch needs duplex: half for a streamed body, and can't repeat it.
- Count the bytes of the whole body in a TransformStream. Past 25 MB and 64 KB stop the request to the API and answer 413 without waiting for it. Below that the API decides about the file. Its answer can come before the body has ended: take it, and don't report a broken connection.
- Dropping is an extra. The file field does everything with a keyboard.
- Not now is an answer and not an error. Don't ask again on this visit.
- The text about consent is honest: parts of the statement go to a company outside, and Portled can't take them back.

Plan first: before writing code, show your plan (how a body goes from the browser to the API, and each way it can end) and wait for an OK.
```

#### 4.2 Reading a review

```text
Implement step 4.2 (Reading a review) from docs/development-plan.md.

Read: docs/mockups/screens.html (Review, Phone), and portled-api's docs/import-pipeline.md#validation-checks, #ledger-matching and #review.

Skills: building-components with its part on text from a document, writing-routes, calling-the-api for paging, writing-tests.

Focus:
- Ready is one flag of the API. If you catch yourself looking at severity to decide it, stop.
- fields are strings as the document gave them, and can be invalid. An amount there is a Decimal only if it passes the check. Otherwise show it as text.
- edits with null means that the person cleared the field, and that isn't the same as no edit.
- A candidate that is a balance snapshot is found in the list of its account. Deposit terms are found through the account on the item's day.
- A statement can have thousands of items. Never load them all. The contract has ways to ask for those that need a decision alone, for a list from a place on, and for one item, since portled-api 5.6 and 5.6.1.
- clear is false for a decided item too. What an item says is one of three: decided, ready as proposed, needs you.

Plan first: before writing code, show your plan (which calls the list and the item make, and what each issue says) and wait for an OK.
```

#### 4.3 Deciding: accounts, recording, linking and skipping

```text
Implement step 4.3 (Deciding: accounts, recording, linking and skipping) from docs/development-plan.md.

Read: docs/mockups/screens.html (Review), and portled-api's docs/import-pipeline.md#accounts-at-review, #which-decisions-are-possible and #what-a-decision-changes.

Skills: building-forms with its part on changes without a key, building-components for focus and announcements, writing-tests.

Focus:
- Take the revision from the page that the person saw, and not from a fresh read: that is what protects them.
- One change can alter many items, and its answer has no counts. The loaders run again after a success, so don't patch the list or the counts by hand.
- Clearing a pair with with_item_id: null is different from leaving it out.
- The API refuses only what the ledger could never post. Warn in words, and don't forbid what it allows.

Plan first: before writing code, show your plan (what each button sends) and wait for an OK.
```

#### 4.3.1 Correcting what was read

```text
Implement step 4.3.1 (Correcting what was read) from docs/development-plan.md.

Read: portled-api's docs/import-pipeline.md#what-an-edit-settles and #items-that-cant-be-posted.

Skills: building-forms, building-components, writing-tests.

Focus:
- Three things differ: a field that wasn't touched, one that was cleared, and one that was confirmed. The request shows which.
- A date field can't show 2026-02-30. Show what was read beside an empty field.
- asset_hint has to equal an identifier of one of the person's assets. Offer those.
```

#### 4.3.2 Joining the two sides of a transfer or an exchange

```text
Implement step 4.3.2 (Joining the two sides of a transfer or an exchange) from docs/development-plan.md.

Read: portled-api's docs/import-pipeline.md#joining-two-legs.

Skills: building-forms, building-components, writing-tests.

Focus:
- A decision about one leg is the pair's. Show both sides wherever one is shown.
- The difference is in the candidate. Don't subtract.
- A cash_in that may be a receipt is changed with edits.type, after which the API joins or offers them. It is not a join of its own.
```

#### 4.4 Recording the file

```text
Implement step 4.4 (Recording the file) from docs/development-plan.md.

Read: docs/mockups/screens.html (Review, Statements), docs/decisions/0008, and portled-api's docs/import-pipeline.md#commit, #outdated-proposals and #items-that-cant-be-posted.

Skills: building-forms with its part on the key, calling-the-api with its part on unknown outcomes, writing-tests.

Focus:
- A refused commit can raise the revision, because the API matched again. Read the import before the person tries once more.
- The commit's body holds the revision, so the same key with a newer revision counts as other content. Read the import, and see what is true.
- A path is items.<uuid>.<field>. It leads to the item and its field.
- 120 seconds is longer than some limits on the way. Check the server's own.
- The record of each item is in the item, since portled-api 5.6.1. Don't match IDs of the answer with items by their order.
- needs_decision 0 allows the button and promises nothing. Don't count what will be created or linked: that comes with the answer.

Plan first: before writing code, show your plan (each refusal, what it says, and where it leads) and wait for an OK.
```

#### 4.5 The page of a PDF with the cited place highlighted

```text
Implement step 4.5 (The page of a PDF with the cited place highlighted) from docs/development-plan.md.

Read: docs/mockups/screens.html (Review), docs/decisions/0009, docs/architecture.md#response-headers, and BoundingBox in portled-api's docs/contracts/document-extraction-v1.yaml.

Skills: building-components, writing-routes for the route that serves the file, writing-tests, reviewing-code with its part on security.

Focus:
- Check the options of getDocument in the source of the installed version. They change between major versions, and an unknown one is ignored without a word.
- The worker is a module and comes from our own origin. Its own response carries the policy, and that one counts inside the worker.
- bbox holds decimal strings. This is the one place where they become numbers.
- page.view gives the visible part. Add its origin, then put two opposite corners through convertToViewportPoint and sort the results. There is no convertToViewportRectangle in 6.5.438.
- Render at the screen's pixel ratio, cancel a drawing when the item changes, and destroy the document when the page is left.
- Copy the statements for tests from portled-api's fixtures, which are made up, and note the commit.

Plan first: before writing code, show your plan (the component, its life from loading to destroying, and the files that are copied) and wait for an OK.
```

#### 4.6 Reading a statement again

```text
Implement step 4.6 (Reading a statement again) from docs/development-plan.md.

Read: portled-api's docs/import-pipeline.md#re-extraction.

Skills: building-forms with its part on changes without a key, building-components, writing-tests.

Focus:
- The items are gone as soon as the request succeeds. Ask before, and say so.
- There is no key. After an unknown outcome read the stage: queued means that it worked.
- changed_since_revision is why an item needs the person although it looks ready.
- Items get new IDs. An address of an old item leads to the list, and not to an error.
```

### Stage 5 — Release

#### 5.1 Phone and keyboard across all journeys

```text
Implement step 5.1 (Phone and keyboard across all journeys) from docs/development-plan.md.

Read: docs/vision.md whole, docs/mockups/screens.html (Phone), docs/testing.md#rules.

Skills: building-components throughout, writing-tests, debugging-issues for what differs between browsers.

Focus:
- A journey goes from the first page to the result without reloading by hand and without knowing an address.
- In the keyboard runs a click is an error of the test.
- WebKit doesn't focus links with Tab unless asked, as Safari doesn't. Use the browser's own key for it in that run.
- Fix causes in the components, not in single screens.
```

#### 5.2 Acceptance on the real system

```text
Implement step 5.2 (Acceptance on the real system) from docs/development-plan.md.

Read: docs/vision.md#how-we-know-it-works, docs/architecture.md#failure-behaviour, docs/testing.md#end-to-end.

Skills: writing-tests, verifying-work, debugging-issues, writing-docs for docs/handoff.md.

Focus:
- Restart services with docker compose restart or stop and start on the two test projects only.
- After a restart of portled-ui the sessions are gone. The test goes through Keycloak without typing the password again.
- For isolation walk app/routes.ts, so that a route added later is covered.
- What fails here is fixed here if it is small. Otherwise propose a step with a new number.
```

#### 5.3 README, quickstart and handoff

```text
Implement step 5.3 (README, quickstart and handoff) from docs/development-plan.md.

Read: README.md of portled-api, docs/operations.md, docs/vision.md.

Skills: writing-docs throughout, verifying-work for the dry run.

Focus:
- Follow your own text in an empty directory, without using anything you know. What you had to guess is missing.
- Pictures come from the demo portfolio, in light and in dark.
- Say honestly that statements wait until portled-doc-extractor exists.
- No address, name or path of one machine.
```
