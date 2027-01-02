# Architecture

How portled-ui is built: its parts, where code goes, what a request passes through, and what happens when something fails. What the service owns and what it must never do is in the [system architecture](https://github.com/sokol88-dap/portled-platform/blob/main/docs/system/architecture.md), and how it talks to its neighbours in the [contracts](https://github.com/sokol88-dap/portled-platform/blob/main/docs/system/contracts.md).

## Components

```mermaid
flowchart LR
    subgraph Browser
        P["Pages<br/>React, hydrated"]
        D[("sessionStorage<br/>typed text, not yet saved")]
        P --- D
    end
    subgraph Server["portled-ui server: one Node.js process"]
        G["Gate<br/>Host, Origin, headers, access log"]
        R["React Router<br/>middleware, loaders, actions, rendering"]
        S["Sessions<br/>tokens, in memory"]
        A["API client<br/>timeouts, renewal, refusals"]
        G --> R --> A
        A --- S
    end
    P -->|"cookie, same origin"| G
    A -->|"Bearer token"| API["portled-api /api/v1"]
    S -->|"code, refresh"| K["Keycloak"]
    Browser -->|"sign-in and sign-out pages"| K
```

- **One process** serves the pages, their data and the assets. It holds the sessions, so there is exactly one instance ([system ADR-0002](https://github.com/sokol88-dap/portled-platform/blob/main/docs/system/decisions/0002-portled-ui-is-a-backend-for-frontend.md)).
- **No database, no files, no cache** of financial data between requests. The one thing kept in memory beside the sessions is the API's lists of currencies and countries, for a day, as the API allows. They are the same for everyone and say nothing about anyone.
- **The browser** gets rendered pages and the data that those pages show. It never gets a token, or an address of portled-api.

## Source layout

A directory exists only once a step puts code in it.

| Path | Holds | May import |
|---|---|---|
| `server.ts` | The entry point. In production it loads the build and listens. In development, which only the argument `--dev` of `npm run dev` chooses, it runs Vite in middleware mode and loads `server/app.ts` through it for each request, so a change counts at once, and code that can't be loaded answers `500` until it is corrected. The argument `--specimen` runs the build of the [specimen](#the-specimen) instead of the one that ships. It sets `NODE_ENV` to match and never reads it. On `SIGTERM` it takes no new connection, lets requests finish for ten seconds, and exits. | `node:*`, `express`, and `vite` in development |
| `server/app.ts` | The Express application: the [gate](#the-gate), readiness, then React Router. Vite's SSR input, so the whole server is one bundle with one session store. | `node:*`, `app/.server`, `app/context.ts` |
| `app/root.tsx` | The document, its stylesheets and the error pages. It also restores [the place on a page](#the-place-on-a-page). Nothing about a person: it is rendered for a `404` too, where no middleware runs. | `components`, `text`, `amounts`, `dates`, `styles` |
| `app/routes.ts` | Every route, written out. The [specimen](#the-specimen) is there only in its own build. | — |
| `app/entry.server.tsx`, `app/entry.client.tsx` | Rendering with the nonce, and hydration. The second also listens for a [signing out](#ending) in another tab. | What a route may, but `app/entry.client.tsx` nothing of `app/.server` |
| `app/context.ts` | The React Router contexts: the nonce, the request ID, the [caller](#the-caller), the [chosen date and currency](#the-chosen-date-and-currency). | types |
| `app/routes/` | Route modules: `loader`, `action`, `middleware`, `meta` and the screen. Thin. `send.server.ts` is what the actions of all forms share: it sends a change, makes the answer of it, reads what may have been saved, and finds the way back. `send-quote.server.ts` adds what the two pages for rates and prices share, `send-balance.server.ts` what the two for balances do, and `send-operation.server.ts` sends an operation under the key of its form and finds out [which version was saved](#a-form-with-a-key). `operation.held.ts` and `operation.latest.ts` have no screen: they give the form of an operation [the day before](#adding-an-operation) and an account's latest operations. | `app/context.ts`, everything below |
| `app/components/` | Components that several screens use, each with its CSS Module, `<EntryLink>` to the form for what is missing and `<SavedNote>` on the page after a form, `<Amount>`, `<BusinessDate>`, `<HoldingPlace>` and `<HeldUnits>`, `<HowKnown>`, what a total lacks in words (`missing.tsx`), `<Shortfall>`, what a change would leave too little of, `<FirstDay>`, [the guide of the first day](#the-guide-of-the-first-day), `<CheckboxField>` for a yes or a no, `<TextAreaField>` for text of several lines, `<RadioField>` for one of a few where each needs words of its own, `<OperationRow>`, `<Evidence>` and `<History>` among them, `<Panel>`, a screen [beside another one](#the-panel-in-the-address), and `<Frame>`, what stands around every screen of a signed-in person. | `text`, `amounts`, `dates`, `view` |
| `app/styles/` | `tokens.css`, every colour, size and space, and `base.css`, the look of native elements ([ADR-0004](decisions/0004-native-elements-and-css-modules.md)). Only `app/root.tsx` imports them. | nothing of the app |
| `app/text/` | `en.ts`, the catalog of all text, and `text.ts`, which reads it: `text()` and `<Text>`. `codes.ts` has the sentence for each code of the API, `reasonText`, `failureText` and `issueText`, and `wordFor` the words for a value of its enumerations, such as a type of operation. `specimen.ts` is the catalog of the specimen, because `en.ts` ships. | nothing of the app |
| `app/amounts/`, `app/dates/` | Decimal strings, business dates and moments: their types and format, and `AmountsHidden`, the context that says whether amounts are hidden ([ADR-0005](decisions/0005-amounts-and-dates-are-strings.md)). | `text` |
| `app/view/` | The chosen date and currency: `readView` reads them from the address, `shownDay` says which day is shown, `ViewLink` and `viewPath` keep them on the way to another screen, and `changedView` changes them on this one. `entryPath` leads to a form that comes back here. `withKnownCurrency` refuses a currency that the API's list lacks. `grouping.ts` has [the list in the address](#the-list-in-the-address), `paging.ts` [the page in the address](#the-page-in-the-address), and `filters.ts` [the filters in the address](#the-filters-in-the-address). `useNextSearch` gives the query that a link changes one thing of, also while a navigation is under way. | `dates`, `text` |
| `app/forms/` | What every form shares ([Forms](#forms)): `values.ts`, the names and the request that they become, `submission.ts`, what is sent beside them, `answer.ts`, `drafts.ts`, `form.tsx` with `Form`, and `rows.tsx` with [`Rows`](#a-page-with-several-requests), whose work on values is in `row-values.ts`. `key.ts` makes [the Idempotency-Key](#a-form-with-a-key) ([ADR-0008](decisions/0008-forms-keep-their-key-and-their-text.md)). `operations/` has [the form of an operation](#adding-an-operation): `kinds.ts`, what a kind is and which there are, a file for each, such as `cash.tsx`, and `held-before.tsx`. Also what forms of one kind of record share, `institution-fields.tsx`, `balance-fields.tsx` with `balance-values.ts`, and `account-fields.tsx` with `account-values.ts` for the request of a new account, what the ledger has of each marked version, `version-there.tsx` with `quotes-there.tsx` for a rate or a price, and the button to sign out, because it clears the drafts. | `text`, `amounts`, `dates`, `view`, `components` |
| `app/pdf/` | The PDF page ([ADR-0009](decisions/0009-pdf-pages-on-a-canvas.md)). The only place that turns a string into a number to draw with. | `components` |
| `app/contract/api.ts` | Types generated from the contract file ([ADR-0002](decisions/0002-types-from-the-contract-by-our-own-script.md)). Never edited. | The types of `amounts` and `dates`, and nothing else |
| `app/.server/` | Everything that must not reach the browser. The build fails when browser code imports it. | `node:*`, libraries, `contract` |
| `app/.server/config.ts`, `log.ts` | [Configuration](#configuration) and [logs](#logs). All of `app/.server/` may import them. | |
| `app/.server/http/` | The parts of the gate. | |
| `app/.server/identity/` | Keycloak, the sessions, the sign-ins under way, the cookies. The only code that sees a token. | `openid-client` |
| `app/.server/api/` | The API client: one transport in `client.ts`, the ways in which a call can fail in `results.ts`, and typed functions per resource. It asks a `TokenSource` for tokens, an interface that the session implements without importing it. | `undici`, `identity` |
| `app/.server/screens/` | What one screen needs when that takes several calls, put together. `names.ts` finds the names for the IDs of an answer, and says of a holding where it is, how much it is and what its amount leads to, `operation-rows.ts` makes the rows of a list of operations, `opening-pages.ts` says on which page of them an opening balance stands, `evidence.ts` takes from an excerpt what may reach the browser, `quote-entry.ts` says which rate or price an address or a missing value names, and which quotes are there already, `institutions.ts` puts the institutions and the countries in the order of their names, `operation-entry.ts` says what the form of an operation offers and what an account held the day before, `refusals.ts` [what a refusal says more](#refusals), for any change, and `stated.ts` reads what an operation states from its `facts` or from [the payload of a revision](#what-an-older-revision-says), `first-day.ts` says whether [the guide of the first day](#the-guide-of-the-first-day) is still shown and what is done of it, and `balances.ts` says what the two pages for balances show, which balance a version that was sent has become, and what their refusals say beyond the others. | `api`, `amounts`, `dates` |
| `scripts/` | `checks`, the type generator, `check-skills.ts`, `e2e`, the demo portfolio. TypeScript files are run by Node.js directly. | |
| `tests/` | [testing.md](testing.md) | |
| `deploy/docker/` | Dockerfile, Compose project, health check. | |

**Dependencies point down.** A component never imports a route or a form. Types from `app/contract/api.ts` may be imported anywhere. `amounts` and `dates` know nothing about the API, and in `text` only `codes.ts` knows its codes. Only `app/.server/api/` uses `undici`, and only `app/.server/identity/` uses `openid-client`. `scripts/load-demo.ts` is the one exception: it signs in for itself and is no part of the server. `tests/unit/architecture.test.ts` checks these rules on the import statements.

**The build proves what the browser gets.** React Router fails the build when a `.server` module lands in the browser's bundle. A test then searches the built browser files for `/api/v1`, `Bearer`, `client_secret`, `PORTLED_UI_` and `openid-client`, and fails on a hit.

### The specimen

`app/routes/specimen.tsx` shows every basic component in every state, to a person and to the browser tests. `SPECIMEN=1` at the build puts its route into `app/routes.ts` and sends the result to `build-specimen/`. So the build that ships, in `build/`, can't contain it, and `tests/server/shipped-build.test.ts` proves that on the built files.

| Address | Shows |
|---|---|
| `/specimen` | Every component |
| `/specimen?amounts=hidden` | The same with amounts hidden |
| `/specimen?broken` | The general error page, because the route fails on purpose |

`npm run specimen` builds and starts it at the public URL.

## The path of a request

### The gate

`server/app.ts` runs these for **every** request, assets and unknown paths included, in this order:

1. **Request ID.** A new UUID for each request, in every log line about it. A value sent by a client is ignored. From here on the request has its line in the log, also if it is refused or aborted.
2. **Response headers** ([below](#response-headers)), set first, so that a refusal carries them too.
3. **Host.** A `Host` other than the public URL's gets `400`, and so does a request without one. `X-Forwarded-*` is never read. A target that isn't a path gets `400` too, because `http://evil.example/` names a host of its own, and so does a path that can't be decoded, such as `/%ZZ`, because React Router would print it.
4. **Origin.** A request that isn't `GET` or `HEAD` must carry an `Origin` equal to the public URL, or it gets `403`. A missing one, `null`, and another port are refused. `allowedActionOrigins` of React Router checks UI routes only, so it can't replace this.
5. **`GET /health/ready`** answers `200 {"status":"ready"}`. It depends on no other service. Any method but `GET` and `HEAD` gets `405`.
6. **Assets** from `build/client`. Files under `/static/` have a hash in their name and are cached for a year. A missing one gets its `404` here and never reaches React Router. Nothing is redirected. In development Vite stands in this place, so its files are behind the gate too.
7. **React Router**, with a `RouterContextProvider` that holds the nonce and the request ID.
8. **`answerFailure`**, for the errors that 6 and 7 pass on. It keeps a status from 400 to 499 and makes everything else a `500`, which it logs. It takes back the headers of the answer that failed, sets those of the gate again, and sends the status as plain text. Express's own handler would replace the policy and print the error with its message.

**What Express gives up on** reaches the callback that `createApp` passes to it. A target in which Express finds no path, such as `foo://evil.example`, runs none of the functions above, so the callback gives it a request ID, the headers and `400`. If an error comes after the answer has begun, the callback ends the connection, so that the browser doesn't take half an answer for a whole one.

**What Node.js would answer by itself** comes to the gate instead, as far as it is a request: one without `Host`, and one with an `Expect` that Node.js doesn't know. What Node.js can't parse, such as a malformed request line or a header that is too large, never becomes a request. It gets Node.js's own bare answer, without our headers and without a line in the log. In development the upgrade to Vite's WebSocket goes from Node.js straight to Vite, which checks host and token itself.

### In React Router

```mermaid
sequenceDiagram
    participant B as Browser
    participant M as signed-in middleware
    participant L as loader or action
    participant C as API client
    participant S as session
    participant A as portled-api
    B->>M: GET /?on=2026-10-31 (cookie)
    M->>S: find the session
    S-->>M: found, its token renewed if it was due
    alt none, or it ended with that
        M-->>B: to /auth/sign-in?return_to=…
    else Keycloak is away and the token is over
        M-->>B: signing in isn't possible now
    else found
        M->>L: context holds the caller
        L->>C: portfolioSummary(caller.api, …)
        C->>S: an access token with a minute left
        S-->>C: token, renewed if needed
        C->>A: GET /api/v1/portfolio/summary
        A-->>C: 200
        C-->>L: typed answer
        L-->>B: page, or data for the page
    end
```

- **One layout route, `app/routes/signed-in.tsx`, is the parent of every route that needs a person.** Its `middleware` finds the session and asks it for an access token, which [renews](#renewing) one that is due. So a page that makes no call doesn't greet someone whose session Keycloak has ended. The layout also has a `loader`, because React Router runs server middleware on a navigation in the browser only when some loader is called. The routes outside it are few and named in a test: signing in, the callback, signing out and the signed-out page.
- **Nothing under the layout answers without a session.** Middleware runs before React Router looks for an action, so a `POST` without a session is sent to sign in, whether the route has an action or not. With a session a route without one answers `405`.
- A `404` runs no middleware, and the page of a `405` may be the root's. So `root.tsx` and its error page show nothing that belongs to a person.
- `request.url` holds React Router's own details, such as `.data`. Loaders and actions read the `url` argument instead.

### The caller

A loader gets `context.get(callerContext)`, a `Caller`:

| Field | What it is |
|---|---|
| `api` | A `CallerApi`: the API client, bound to this session and this request. The typed functions of `app/.server/api/`, one for each call, take it first, as in `me(api, signal)`. There is no function that takes a path. |
| `person` | The `id` that `GET /auth/me` gave, and the name from the ID token. The token also holds the email address and the user name, which nobody reads, keeps or logs. |

It has no token, and nothing on it can return one.

A call of `api` that ends in `SessionEnded` ends the session and sends the browser to sign in, whichever route made it. The middleware of the layout sees to that, so no loader or action handles it.

### What a page may ask for

- Loaders run in parallel, and those of one screen ask in parallel too, with `Promise.all`.
- A loader returns what the screen shows, and not whole API answers: it is all written into the page.
- **What has to fit together comes from one answer**, because a change may lie between two. A total, its groups and its holdings, each with its latest statement and the difference, are one answer of the summary. So figures that have to agree never come from two answers. What doesn't have to agree may stand together: names from the catalog, and the opening balances among the operations of an account, because each of those rows is right by itself. The evidence of a statement comes from the list of balances, by the ID that the holding of the summary names, and never from "the latest" of that list. If no call gives what a screen has to show as one, that is a request to portled-api.

- **The evidence of an operation** comes only with that one operation. So a list says nothing about it, and never asks for each row.
- **An excerpt goes to the browser as its words, its place and the ID of its import**, and nothing else. The ID is for the link "Open file", which leads to [a route of ours](#files). `file_url` is an address of portled-api, so it stays here, with the box around the excerpt.

### What an older revision says

The `payload` of a revision is a record in no fixed form ([portled-api's ADR-0029](https://github.com/sokol88-dap/portled-api/blob/main/docs/decisions/0029-an-operations-facts-in-the-form-of-a-command.md)): a purchase has its currency as an object, a sale names its cash by an asset, a small number may be `1E-7`, and that of a void is empty. `statedBy` of `app/.server/screens/stated.ts` reads it field by field, takes a value only if its form is right, and leaves out the rest. It reads `facts` too, because a newer portled-api may bring a type that isn't in the contract.

- What an operation belongs to and what it is paid on come from `facts` alone.
- A voided operation has no movements, so its page shows its `facts`, which it stated last, with the lots that they name. They have no sign, and the page gives them none.

## Sessions

`app/.server/identity/` implements [system ADR-0002](https://github.com/sokol88-dap/portled-platform/blob/main/docs/system/decisions/0002-portled-ui-is-a-backend-for-frontend.md).

### Two addresses of Keycloak

The issuer, `PORTLED_UI_OIDC__ISSUER`, is the public address. The server reaches Keycloak at `PORTLED_UI_OIDC__BACKCHANNEL_URL`. In the discovery document that Keycloak serves there, `issuer`, the authorization endpoint, the end-session endpoint **and the revocation endpoint** are at the public address, and the token endpoint and the keys at the address that was asked. The browser uses the authorization and the end-session endpoint. The server uses the other three, so it reaches the revocation endpoint only through the mapping below.

`openid-client` checks that the discovered issuer equals the URL that `discovery()` was given, but only when that is the issuer itself. A URL with `/.well-known/` in it turns the check off. So:
- `discovery()` gets the **public issuer**, and a `customFetch` that sends a request for the issuer's origin to the back-channel address and leaves every other URL alone.
- `enableNonRepudiationChecks` is passed. By default `openid-client` doesn't check the signature of an ID token that comes straight from the token endpoint, because TLS proves where it is from. Here there is no TLS, so the signature is checked against Keycloak's keys.
- `allowInsecureRequests` is passed, because everything is plain HTTP on one PC in this release ([Loopback only](#loopback-only)).
- **`customFetch` uses `node:http`, with a new connection for each request.** `fetch` doesn't tell whether a connection was made, and [renewing](#renewing) depends on that. A connection from a pool may be closed by Keycloak at the moment of its next use, and that would cost a refresh token. It is a few connections in five minutes.
- `timeout` is 5 seconds, and 2 for the two questions that a person waits for before the browser is sent to Keycloak. The configuration is kept for renewals and read again at each sign-in.

### Signing in

1. `GET /auth/sign-in?return_to=<path>` makes a sign-in: `state`, `nonce`, PKCE verifier and `return_to`, kept in memory for ten minutes. A cookie of its own ties it to this browser: the name, `portled_ui_signin_<random>`, ends in the random part of the `state`, and the callback reads the one that its `state` names. It works once. Two tabs can sign in at once, because each `state` is a sign-in of its own. Under one name the cookie of the tab that asked last would replace the other. **Before the browser is sent away, the server asks Keycloak for its discovery document, every time**, with two seconds to answer. A configuration found earlier says nothing about now. Without an answer the page says that signing in isn't possible now, and offers to try again.
2. Keycloak sends the browser to `GET /auth/callback`. The server exchanges the code, and `openid-client` checks the state, the nonce, the issuer, and the ID token with its signature. The [table](#when-a-sign-in-fails) says what happens if something is wrong. An answer that doesn't say when the access token ends counts as wrong too: a session without an end would go round for ever.
3. `GET /api/v1/auth/me` creates the person's local user on the first visit. A `401` here is followed by one renewal and one repeat, as [everywhere](#renewing). A second one is a mistake in the configuration: the page says that the ledger doesn't accept the sign-in. Sending the browser to sign in again would go round for ever. If the API refuses otherwise or can't be reached, or Keycloak can't be reached for that renewal, the session is made all the same, without the person's ID. The middleware of the layout asks again on the next page, and [the layout's error page](#what-a-route-throws) shows what it hears. So a person without access has a session, and signing out can end Keycloak's.
4. The session gets a new random ID of 256 bits, and the one that this browser had before ends. The browser is sent to `return_to`.

`return_to` is a path of this site: it starts with one `/`, and not with `//` or `/\`, and is resolved against the public URL to prove that the origin stays the same. The path that it resolves to is what is used, and it is checked once more, because `/.//elsewhere.example` becomes `//elsewhere.example`. Anything else becomes `/`.

**A restart in the middle.** The `state` is `<run>.<first or again>.<random>`, where the run is a random value of this start of the server. So the callback can tell a sign-in that a restart has forgotten from one that is wrong, used or too old, without keeping anything. For a state of another run that is marked `first`, in a browser with the cookie, it starts a new sign-in, marked `again`. That one doesn't start over a second time, whatever happens. It leads to `/`, because `return_to` was in memory.

#### When a sign-in fails

| What | The page | Status |
|---|---|---|
| Before Keycloak's page or after it, Keycloak doesn't answer, answers something that can't be used, or sends an ID token that fails a check | "Signing in isn't possible now", and Try again | `503` |
| The callback isn't a sign-in of this browser, was used, or is too old. Keycloak names an error, or answers `invalid_grant`. | "This sign-in can't be finished", and a new start | `400` |
| The API answers `401` to the new token, and to the one that a renewal brings | "The ledger doesn't accept this sign-in" | `502` |

No session is made, and nothing is redirected. Another try leads to the same `return_to` if the sign-in was found. **An answer of Keycloak that can't be used is logged**, once, as `error.unhandled`, so that a wrong secret or issuer leaves a line for the operator. That holds for the revocation too. "No answer" and a refused sign-in aren't: the line of the request has the status.

### Renewing

An access token with less than 60 seconds left is renewed before it is used. A session has at most one renewal under way, and everyone who needs a token waits for it, also with an access token that still has some time left. No browser that leaves can cancel it. `SessionTokens` in `app/.server/identity/renewal.ts` holds the tokens of a session and is the only code that renews them.

| Outcome | What happens to the session |
|---|---|
| New tokens | Both are replaced. The session's end moves to the new `refresh_expires_in`. |
| `400 invalid_grant` | It ends. Keycloak has refused. |
| No connection was made | It is kept, with its refresh token. The next request may try again once five seconds have passed since the attempt failed. |
| The connection was lost or timed out after it was made, a `5xx`, or the keys for the new ID token can't be fetched | The refresh token may have been used, so it is never sent again. The session goes on until its access token expires, and then ends. |
| Any other refusal, such as `invalid_client` | The same, with an error in the log for the operator. |

- **Whether anything was sent** is decided by the event `connect` of the socket, and not by an error's code. A connection that breaks before the request was written counts as sent. That is the safe side: Keycloak ends a session whose refresh token comes twice.
- **Only the token endpoint itself can be "no connection".** `openid-client` keeps Keycloak's keys for 300 seconds, so after a renewal it often fetches them again to check the ID token. By then the refresh token is used.
- **An answer without a refresh token, or one that doesn't say when it ends,** makes a session that ends with its access token.
- The ID token of a renewal is checked and not used. The name stays that of the sign-in.

While Keycloak can't be reached and the access token has expired, a page says that signing in isn't possible now. The session stays, because Keycloak may be back in a minute. In the code that is the error `NoTokenNow`.

**After a `401` from the API** the token is renewed once, whatever its age, and the request is repeated: the API refused it before it did anything. If the token was replaced since the request was sent, the new one is taken and nothing is renewed. A second `401` ends the session.

### Ending

- **Expiry.** A session is dropped when its refresh token has expired, or its access token if it has no refresh token any more. A sweep runs every minute. While a renewal is under way the answer decides, and not the time.
- **Another sign-in of the same browser** replaces the session. Requests that already have it finish with its tokens. Nothing is revoked, because the new session shares Keycloak's.
- **Signing out** is a `POST` to `/auth/sign-out`. It does three things, in this order:
  1. It deletes the session here. That holds whatever follows. A renewal that is under way can't bring it back, and the requests that wait for it get no token.
  2. The server revokes the refresh token, with `tokenRevocation` of `openid-client`. If a renewal is under way, it waits for it and revokes the new token. If no other application shares Keycloak's session, this ends it.
  3. It sends the browser to the end-session endpoint with `client_id` and `post_logout_redirect_uri`, which leads back to `/signed-out`. It never sends an `id_token_hint`, because that would hand the ID token to the browser. Keycloak asks a question only if another application still shares the session of this browser. That is portled-api's documentation page after a sign-in there, or `portled-cli` after its device code was approved in this browser.
- **Step 2 also shows whether Keycloak is there.** It gets two seconds in all, the wait for a renewal included. A renewal or a revocation that takes longer goes on behind the answer. Any answer, a refusal too, leads on to step 3. Without one the browser isn't sent to a dead address but to `/signed-out`, which says that the person is signed out here, that Keycloak couldn't be told, and that this browser may get in again without a password until Keycloak's own session ends. It offers to try again. Without a refresh token to revoke, as in that second try, the server asks for the discovery document instead. Keycloak's session was never revoked then, so it asks a question.
- **All drafts are removed when the button is pressed**, before the request leaves. So the button can be pressed only once the page is hydrated. The other tabs of this browser hear it through a `BroadcastChannel`, whatever page they show: `app/entry.client.tsx` listens once for each page. They remove theirs and write no more. A page under the signed-in layout also goes to `/signed-out`, so nothing about the person stays on the screen either. A page outside it, such as a `404`, says nothing about anyone and stays. `/signed-out` removes the drafts of its tab once more. A browser can bring a closed tab back together with its `sessionStorage`, and no message reaches a closed tab. So signing out also writes its time to `localStorage`, the time and nothing else, and a draft that is older is removed instead of restored.
- **Without a time of signing out no draft counts.** A browser can refuse to write it, because it is full or blocks its storage. Then signing out removes the old one, which needs no room, and a draft that comes back later is removed too. A form that opens and finds no time writes the present one before it writes a draft. Each part of this is tried by itself, so none that fails stops another, nor the request to sign out.
- **A form that was open when somebody signed out writes nothing any more**, also while Keycloak's page doesn't answer, and also for an answer that comes late. Such an answer leads nowhere and asks for nothing either: without a session that would end at sign in, and take the place of the signing out. A form that is opened after a new sign-in writes again.
- **A restart** ends every session. The next request goes through Keycloak and comes back, usually without a question.

### Cookies

| Cookie | Holds | Lifetime |
|---|---|---|
| `portled_ui_session` | The session ID | The browser's session |
| `portled_ui_signin_<random>` | A random value that ties one sign-in to the browser. One for each, with `Path=/auth/callback`. | Ten minutes |
| `portled_ui_amounts` | `hidden`, while amounts are hidden | One year |

All are `HttpOnly`, `SameSite=Lax`, without `Domain`, and but for the second `Path=/`. They can't be `Secure` over plain HTTP: not every browser keeps such a cookie on loopback.

## Calls to portled-api

`app/.server/api/` has one transport over `undici`, with the timeouts of the [contracts](https://github.com/sokol88-dap/portled-platform/blob/main/docs/system/contracts.md#failures).

| Kind | Connect | In all | Repeated |
|---|---|---|---|
| Read | 2 s | 15 s | Once, after a failed connection |
| Change | 2 s | 30 s, a commit 120 s | Never |
| Upload | 2 s | 120 s | Never |
| Download | 2 s | 30 s to the first byte, then 30 s without progress | Never |

- **In all** counts from the call to the end of the answer's body: the wait for a token and a repeat are part of it. A token source has a time limit of its own.
- **A download** has no limit in all. Its first 30 seconds count from the call to the first byte, tokens included. After that each piece of the file has 30 seconds for itself, and they run only while this server waits for the API. A browser that takes its time doesn't end the file.
- **A change is never repeated after a failure.** Only a `401` is followed by a second request, for a read and a change alike, because the API did nothing ([Renewing](#renewing)).
- **Whether anything was sent** is what undici did, and not what an error says. The client notes when undici begins to write a request on a connection. If it never did, nothing was sent, whether the connection was refused, no address was found, or the time was over first. A list of error codes would miss some.
- **Every answer is read to its end**, a refusal too, or its connection can't be used again. Redirects aren't followed.
- One `ApiClient` holds the connections for everyone. `for({tokens, requestId})` binds it to one session and one request.

What a call can end in:

| Result | When | A screen says |
|---|---|---|
| The answer | `2xx` | |
| `ApiRefused`, for both | `4xx`, or `503` with a reason. Carries the status, `reason`, `fields`, the reason's details, and `Retry-After` if it was sent. Never the API's `message`. Without an envelope that can be read, a `4xx` is a general refusal: its `reason` is `null`. | [Refusals](#refusals) |
| `ApiUnreachable`, for a read and a download | No connection, a lost one, a time limit, any other `5xx`, or an answer that makes no sense, such as a redirect, a success that isn't JSON, or a file of another size. The API answers `500` while PostgreSQL is down. | The ledger can't be reached |
| `ApiUnreachable`, for a change | No connection was made. **Nothing was sent.** | The ledger can't be reached. Nothing was saved. |
| `OutcomeUnknown`, for a change only | The request was sent and no whole answer came, or one that is neither a success nor a refusal: any `5xx` but a `503` with a reason, a redirect, a success that isn't JSON. The API's `internal_server_error` says nothing about what was saved, so it counts here. | It isn't known whether this was saved. |
| `SessionEnded` | A second `401`, or no token can be had | To sign-in, by [the caller](#the-caller) itself |
| `NoTokenNow`, for both | There is no token now, because Keycloak can't be reached. **Nothing was saved**, and the session stays. The session throws it, and the client passes it on: the ledger wasn't asked, or had refused with `401`. | Signing in isn't possible now |

- **A change doesn't get `request.signal`.** The browser aborts a request when a person moves on, and passing that on would turn a cancelled navigation into an unknown outcome. Reads and downloads do get it. A read that ends this way, or a download before its first byte, ends with the signal's own reason and with none of the results above.
- **An unknown field** in an answer is ignored, and an unknown value, such as a new `stage`, is shown in general words ([system ADR-0004](https://github.com/sokol88-dap/portled-platform/blob/main/docs/system/decisions/0004-public-api-contract-file.md)). So a type from an answer is always open, `"queued" | "review" | (string & {})`, and each `switch` over one has a `default`.

### Lists that are kept

`app/.server/api/reference.ts` keeps the API's currencies and countries, one list of each for the whole server. They are the only answers that outlive a request.

- **A list is kept for 24 hours from the moment of its question**, as the API allows. Then the next person who needs it asks again.
- **One question at a time.** It carries the token of whoever needs the list first, and everyone else waits for its answer. It doesn't get that person's `request.signal`, or somebody who leaves would break it for all who wait.
- **A failure is never kept, and only the ledger's own is shared.** `ApiUnreachable` holds for all who wait. Any other failure, such as a session that has ended, `NoTokenNow` or a `403`, is about the person whose token was used. They alone get it, and the others ask with their own, again one at a time.
- If the list of currencies gives no answer, the frame stands without currencies to choose from, and a screen with amounts fails as with any other call.

### Files

- **An upload is passed on as it arrives.** The browser's form holds exactly the fields that `POST /imports` takes, and leaves out an optional one that is empty, because the API refuses an empty `account_id` or `language` and nobody changes the body on the way. The action hands `request.body` and its `Content-Type` on. It never calls `request.formData()`, which would hold the file in memory. What the API doesn't take, the `Idempotency-Key`, travels in the query of our own URL.
- It can't be repeated after a `401`, so it asks for a token with at least 150 seconds left.
- **Two limits.** The API measures the file: more than 25 MB (26,214,400 bytes) gets its `413 file_too_large`. This server can't tell the file from the form around it, so it counts the whole body and stops at 25 MB plus 64 KB with a `413` of its own. A file that is a little too large is refused by the API at its very end. One that is much too large is stopped here, where a refusal in the middle of the body could break the connection before the API's answer arrives. Both read the same to a person. An operator who raises `PORTLED_MAX_UPLOAD_BYTES` in portled-api has to change this constant too.
- **A download** is `/statements/:importId/file`, which passes the API's stream on. The PDF page reads the same route.
  - **It answers in a middleware.** Without a component on the route a failure would be sent as JSON, and with one React Router would take the bytes of a loader for the data of a page. A middleware that returns a `Response` sends it as it is, and what it throws before `next()` is the layout's error page with its status. No loader has run then, so [the frame](#what-a-route-throws) has only the navigation and the button to sign out.
  - **A request of React Router for its data gets no file**, but is led to the document with `redirectDocument`. The back button makes one, if the page of a failure was left by a link. The browser then saves the file or shows the failure anew. After a file the page that was there stays, with the file's address above it until the next link.
  - **It sets two headers itself** and passes none of the API's on. `Content-Type` is the API's if it is CSV, XLS, XLSX or PDF, and otherwise `application/octet-stream`. Express adds `charset=utf-8` to `text/csv`, which changes nothing: a browser saves the bytes as they are. `Content-Disposition` is `attachment` with the name in the form of [RFC 8187](https://www.rfc-editor.org/rfc/rfc8187), `filename*=UTF-8''…`. [The gate](#response-headers) has already set `nosniff` and `no-store`, and a route that set them again would send them twice.
  - **The name and the size come from `GET /imports/{import_id}`, which is asked first**, because the API sends the file without a name. If they can't be had, no file has begun that would have to be ended.
  - **Only a `200` with exactly `size_bytes` bytes is the file.** Another status, such as `206`, or another `Content-Length` is refused before anything is passed on. Without a `Content-Length` the bytes are counted on the way, and the answer breaks off if they end too early or are too many. A clean end of the API's stream proves nothing by itself.
  - **A failure before the first byte is a page.** After it the answer has begun, so a file that breaks off or stalls destroys the connection. A clean end would leave a short file that looks whole.
  - **"Open file" is a plain link without the attribute `download`**, with which a browser could save the page of a failure under the name of the file. It keeps the chosen date, which the links on that page need.

### What a route throws

In production an `Error` reaches an `ErrorBoundary` without its class and its fields. Only what is made with React Router's `data` arrives whole. So a loader and the middleware throw `pageFailure(error)`, of `app/.server/api/page-failure.ts`:

| Error | What the layout's error page gets | What it says |
|---|---|---|
| `ApiUnreachable` | `{problem: "unreachable"}`, `503` | The ledger can't be reached, and Try again |
| `ApiRefused` with `404` | `null`, `404`. From an action `{version}`. | "Not found", and nothing more, with a link to the start page. A route throws the same, `notFound()`, for an ID that can't be one, and doesn't ask the ledger. |
| Any other `ApiRefused` | `{problem: "refused", reason, retryAfter}` with the API's status. `retryAfter` is the header `Retry-After` if it is a whole number of seconds, and otherwise `null`. From an action `version` too. | For `403` "No access" with the reason, and the button to sign out. Otherwise the reason, the time to wait if there is one, and Try again. |
| `NoTokenNow` | `{problem: "sign_in_unavailable"}`, `503` | Signing in isn't possible now, and Try again |
| Anything else | The error as it is | The general error page, and Try again |

**Try again loads the address as a document**, because what failed may have been this server: when it restarts during a save, the fetch of the action fails, and React Router shows the general page and leaves the address as it is. Then the way leads back to the form, and [the mark in the draft](#forms) does the rest. "Not found" has no Try again.

**An action passes the ID of the version that it has sent**, `pageFailure(error, id)`. A refusal is a definite answer about it, so the error page clears its mark with `useRefusedVersion`, and the text stays for the next opening. The page says nothing more than without it. The other failures say nothing about a version, so they carry none.

**The error page stands in the frame**, so the date, the navigation and signing out stay. There is no frame around "No access", because there is nowhere to go. If a middleware fails, the layout's own or that of [a download](#files), no loader has run, and the frame has only the navigation and the button to sign out.

Nothing else of the API's answer gets on. `handleError` isn't called for any of them but the last: the lines `api.request` and `session.renewed` say why.

## The contract

`docs/contracts/portled-api-v1.json` is an unchanged copy of portled-api's file. The types in `app/contract/api.ts` are generated from it, and the stand-in for tests checks against it.

A step that needs an addition of portled-api copies the newer file first:

1. Take the file from a commit on portled-api's `main` that has the step it waits for, and replace the copy byte for byte.
2. Write that commit and `info.version` into `docs/contracts/README.md`.
3. Run `npm run contract:generate`. At a construct that it doesn't know it stops, names the place, and writes nothing. Add the construct to `scripts/generate-api-types.ts` then, with a test.
4. Set `tests/e2e/portled-api.ref` to the same commit, from step 1.3.1 on.
5. Read the diff of the contract. Only what is in it exists. If a name or a shape differs from what a document here says, the contract is right: correct the document.
6. Add the texts for new reason codes. `npm run test:unit` names the missing ones.

## Refusals

The API's `reason` becomes words from the catalog, never its `message`.

- **Beside the field.** A form field's `name` is the path of the API's field, such as `debit.amount` or `fees.0.quantity`. So `fields[].path` finds its field without a table. A path that no field on the screen has is shown at the top of the form, with the label of what it names. Nothing is dropped.
- **At the top.** A reason without a field, with its details in words: the shortfall with its day, the operations that a change would break, the newer revision.
- **A shortfall links to its account on its day**, which can be years after the entry. On the form of an operation the API's `insufficient_quantity` names no field, so the action puts it at the amount too. Then the sentence and the shortfall stand there, where the focus goes, and not a second time at the top.
- **The unit of a shortfall** is the catalog's. A refused change takes back the asset that the ledger made for a new currency, so the catalog may lack it. Then the code that the request named and the minor units of the API's list say what it is.
- **Details are read by the action.** The API states IDs, so the action reads the names for them and returns only what the screen shows, as `details` of the answer. A shortfall keeps its amount and its day if the names can't be read, and the reason stands alone if the rest can't. They are about one answer, so they are gone after a reload.
- **A second starting point** (`opening_exists`) offers both ways out beside what was typed: to count from the earlier day, with `adopt_as_opening`, or to correct the one that is there. Nothing is adopted unless the person ticks the box, and a ticked box stays in view.
- **A balance is the one that was sent** only with its account, asset, day, purpose, quantity and each part, an amount by its value and a part that wasn't stated as none. It still counts, and it replaced just what was sent to be replaced. For a correction the source, the reason and the date of the document are the same too.
- **A balance that another one has replaced** can't be corrected. Its address shows that, leads to the newest one, and offers no Save. A correction that was beaten to it gets `already_superseded` with the same link.
- **As a page.** `403` says who to ask and offers signing out. `404` says "not found" and nothing more. That holds for an action too: it throws the page, and [the mark of the version goes](#what-a-route-throws).
- **Unknown codes** get a general sentence with the time, which finds the line in the log.
- **A refusal is about what was sent.** Once the field says something else, its reason goes.

What an action answers, `FormAnswer` in `app/forms/answer.ts`, has the ID of the submission and one of six states:

| State | Status | Means |
|---|---|---|
| `saved` | `200` | It is recorded. Has the address to go to, and the day of the entry or `null` for what is of no day ([Forms](#forms)). |
| `refused` | The API's | Nothing was saved. Has the reasons by field, and those that no field has. |
| `other_person` | `409` | Someone else is signed in now than the person the form was opened by. Nothing was asked or sent. |
| `saved_before` | `409` | The key was used for an earlier version, which is saved ([a form with a key](#a-form-with-a-key)). Has that version's ID, the address of what it made and its day. The ID is `null` if none of the marked versions is it, and the address is the account's. |
| `unreachable` | `503` | Nothing was saved: the ledger, or Keycloak for a new token, can't be reached |
| `unknown` | `502` after a change. After a look-up `200`, or `503` if the ledger gave no answer. | Nobody knows whether it was saved. Has what the ledger holds now, or `null`. |

 After `unknown`, a change without an `Idempotency-Key` reads the current state in the same action, and the answer says what it found.

## Amounts and dates

[ADR-0005](decisions/0005-amounts-and-dates-are-strings.md) has the reasons.

- **`Decimal`** is a string type of its own. Only the generated types, `parseTyped`, and `asDecimal` for a record in no fixed form make one. There is no function that adds, compares by size or converts to a number. `isZero` and `isNegative` look at the characters.
- **Shown** with groups of three digits, a point, a true minus sign, at least the currency's minor units where they are known, and every further digit that isn't zero. Values and totals that the API rounded are shown as sent. Rounded values may not add up to their total, and the screen says so where both are shown.
- **Typed** amounts take digits, one point, and spaces between digits. Commas are taken as groups only when a point follows them, as in `1,300.50`. `1,300` could mean two things, so it is refused with a question. A sign is refused, except where a number can be below zero, as a balance can: there a minus sign is taken, and which part may not be below zero is for the API to say.
- **A field that is filled with a recorded amount** has it as `asTyped` writes it: as it is shown, without its groups. No digit that isn't zero is lost.
- **Minor units** come from the API's list of currencies, from step 2.1 on, and from nowhere else. Where they aren't known, or ISO 4217 states none, nothing is padded: `700 GEL`. `Intl` isn't asked, for names of countries and currencies either: the API's list and another one could differ.
- **`BusinessDate`** is a string `YYYY-MM-DD`. It is never turned into a `Date` in a time zone.

### Today

The API's today is the current date in UTC, and so is the interface's. East of Greenwich a person's day begins earlier.
- Without a chosen date, the screens show today in UTC, and forms start with it.
- After hydration the browser compares its own calendar day with it, as long as no date is chosen. If they differ, a line at the date control says, for example, "Where you are it is already 25 Dec 2026. This shows 24 Dec 2026, today in UTC", or in the west "it is still 23 Dec 2026", with a link that chooses the local day.
- The middleware of the layout asks for today once for each request, so that the frame and the screen in it have the same one at midnight too.
- No date field has a maximum. An entry dated after the chosen date is saved, and the message says that it isn't counted there yet, with a link to its day. That is `<SavedNote>`, which the layout has above every screen. It reads the day from the state of the history entry, so it is there again after a reload of that page. A change of what is of no day, such as a setting, has `null` there, and the note only says that it was saved.
- A timestamp, such as when a file was uploaded, is a moment and not a business date. It is rendered in UTC, which it names, and changes to the browser's zone after hydration.

### The chosen date and currency

They live in the address, as `on=2026-10-31` and `in=USD`, on every screen that shows amounts. Links between those screens keep them. Without `on` the date is today, and stays today tomorrow. Without `in` the currency is the saved display currency. A date that no calendar has is refused beside the control, and no amounts are shown: the ledger isn't asked for any.

- **The middleware of the layout reads the address**, once for each request, into `viewContext`. A loader takes the day from there.
- **Both are chosen in one form of the frame** and take effect with its button or with Enter. A date field reports a change for each part that is typed, and on the way to 2026 the year 0002 is a date too, so nothing happens at a change. The form works before the page is hydrated as well. What is chosen is in its controls alone: a choice from before the hydration, or one that the browser brings back with the page, counts, and React knows of neither.
- The saved display currency is changed on `/settings`. That changes every screen whose address has no `in`, and no other.
- Today and the saved display currency aren't written into the address when they are chosen, so that they are still that tomorrow. If midnight in UTC has passed since the page was loaded, a day that is picked is written down, also the one that was today then. A choice of the currency alone still writes no day. An empty `on` or `in` counts as none.
- **The currencies to choose from** are all that the API's list has, each with its code and its name. The person's own come first: the three of their settings, and each that an account has ever listed, for which the API has a fiat asset. Both parts are by code.
- An `in` that isn't three capital letters is refused beside the control, and so is a code that the list doesn't have. `withKnownCurrency` decides that for the frame and for the screen in it, so the two agree. No quantity depends on the currency, so holdings are shown all the same, and values in the saved display currency, which the total and the column name.
- If the ledger doesn't give the settings, the frame stands without the currencies to choose from. A currency in the address is checked all the same.
- The form keeps everything else that the address names, also before the page is hydrated.

### The guide of the first day

The assets screen shows four steps to a first total until a first account has a balance. Then the total stands in their place. `firstDayOf` of `app/.server/screens/first-day.ts` decides it, from the API's data alone: nothing is stored, so another browser shows the same.

- **A balance** is what an account holds, counted from a known start: a quantity that isn't `null`, with a `history_status` other than `unanchored`. Zero is one. An operation or a holding without a known start is none, and nor are units on their way.
- **The chosen date doesn't matter.** A holding of the summary that is a balance settles it without another call, because it is one on every later day too. Otherwise, if there is an account at all, `GET /positions` is asked for the last day that can be written. A day before the first balance says that nothing was held then, and has no guide.
- **What is held without a balance stays in the list** under the guide, such as a pension without a statement, or operations without a starting point. What keeps a total partial isn't shown, because there is no total.
- The display currency is the saved one, whatever the address names. Without `in` the summary is in it, so `GET /settings` is asked only for an address that names a currency. A new owner has `USD`, and the step doesn't claim that they chose it.
- Each of the first three steps leads to a form by `entryPath`, and the form leads back by `wayBack`.
- The fourth step leads to [the form of an operation](#adding-an-operation) once there is an account. Once the guide is gone, the same link stands beside the total.

### The list in the address

How the assets screen shows its holdings is in the address too, so a reload, a link and the back button find it again. `app/view/grouping.ts` reads and changes it.

| Parameter | Means | Without it |
|---|---|---|
| `group=institution`, `kind` or `currency` | What the holdings are grouped by. Any other value counts as none. | By country |
| `closed=<key>`, once for each | A group whose holdings are folded away, by the API's key. `none` is the group without a key. | Every group is open |
| `empty=shown` | Holdings of nothing are in the list | They are folded away |

- Groups are open unless the address closes them, so that every holding is seen at once.
- Another grouping has other keys, so choosing one drops `closed`.
- Opening and closing a group is a navigation that replaces the entry in the history. It works without a script, and the back button leaves the screen.

### The page in the address

Operations come a page at a time, the newest first: on the page of an account, in the panel and in the list of all of them. `app/view/paging.ts` reads and writes which page the address names.

| Parameter | Means |
|---|---|
| `cursor=<cursor>` | Where the page begins, as the API gave it with the page before |
| `before=2026-10-05` | The day of the last operation of the page before. The opening balances come all at once and from another answer, and this day says which of them stand on this page ([step 2.2](development-plan.md#22-the-account-page)). |

- Both are needed. If one is missing, the day is none, or the API answers `invalid_cursor`, the page is the newest one.
- Another date or currency keeps the page. The operations of an account, and the list of all of them, aren't cut at the chosen date, and the screen says so. Those in the panel are.
- A link to another page loads the document and leads to the list, `#operations`, so the browser moves the focus there. In the panel only the list in it changes, and the panel moves the focus.
- A cursor holds no filter, so every filter goes along with it.

### The panel in the address

`/why/:accountId/:assetId` says why a holding is what it is. It is a child of the assets screen, so the list stays there and the panel opens beside it.

- **From 64rem on it stands beside the list**, and stays in view while the list scrolls. In a narrower window it takes the place of the list. The server can't know the width, so it sends both, and the style sheet shows one. That holds for the headings too: beside the list the panel's is of the second level, and alone of the first.
- **Everything that the address says about the list goes along**: `group`, `closed`, `empty`, `on` and `in`. `ViewLink` keeps only the last two, so it isn't enough there. `cursor` and `before` belong to one holding, and don't go along to another.
- **The list isn't asked for again** when the panel opens, changes, closes or shows another page of its operations. `shouldRevalidate` of the assets screen compares the two addresses without those two parameters, and returns the default in every other case. It can't see that midnight in UTC has passed, which moves the frame to a new day when no date is chosen. So the screen compares its day with the frame's, hides figures of another day, and asks for the list again.
- **It asks for the operations up to the chosen day** by `to_date`, which looks at the day of the earliest leg. So a leg can be later than the chosen day, and says that it doesn't count yet. One of an operation from before the starting point can be after that point, and says that it counts.
- The title of the document never has the amount, because the browser keeps titles.

### The filters in the address

`/operations` lists every operation, the voided ones too. `app/view/filters.ts` reads and writes which of them.

| Parameter | Means |
|---|---|
| `account=<id>`, `asset=<id>` | Those with a leg at the account, and of the asset. Both together mean one leg that is both. |
| `type=<type>` | One of the types that the contract has |
| `from=2026-10-01`, `to=2026-10-31` | The first and the last day of the earliest leg. Both count. |

- An empty parameter counts as none, because a form without a script sends each of its fields.
- **What names nothing is refused beside its field**: a day that no calendar has, an unknown type, an account or an asset that the person doesn't have. Then the ledger isn't asked for any operation, because a list without that filter would look like the answer.
- The form keeps `on` and `in`, and drops the page.

### The place on a page

`<ScrollRestoration>` in `app/root.tsx` keeps how far down each entry of the history was, in the tab's `sessionStorage`. A new screen begins at its top, and the back button leads to the place where the page was left. It knows nothing about anyone but these numbers.

- **A link that changes only a part of its screen has `preventScrollReset`**, or the page would jump to its top.
- **`<Page>` moves the focus to its heading without scrolling.** When the panel closes, the focus goes to the link of the holding instead.
- Beside a panel the list is narrower, so its rows are higher. The assets screen moves by that much, so that the row that was pressed stays where it was.
- Beside the list the panel scrolls by itself. It keeps its own place under `portled-ui:panel`.

### Hidden amounts

- The cookie `portled_ui_amounts` keeps the choice, so the server's first rendering already follows it, also after a restart and before a sign-in.
- The button in the frame posts `amounts=hidden` or `amounts=shown` to `/preferences/amounts?return_to=<path>`, and the answer leads back to that path. The browser stays on the page while it asks, so the page keeps its address, its place and the focus, and its address also if the request fails. `return_to` goes through the same check as that of a [sign-in](#signing-in).
- If the session is gone when the button is pressed, the browser comes back from the sign-in with a `GET`. That leads back to the page and changes nothing, because any site can link to it. The person presses the button again.
- Only a request for a whole document can end on that address, and only if it fails, as after such a sign-in or without a script. It shows the layout's error page. Try again leads back to the page, and the navigation takes `on` and `in` from `return_to`, and nothing else.
- While amounts are hidden, `<Amount>` renders dots and the words "amount hidden" for assistive technology. The amount is in no attribute and no title. Excerpts, the names of sheets, the reasons of revisions and PDF pages are covered too, because they can hold amounts.
- Market prices and rates stay visible: they say nothing about the person. Their source is free text, so it is covered like an excerpt.
- Page titles never contain an amount, hidden or not.
- A form that starts with recorded amounts asks to show them before it opens. What a person types is visible to them.
- It protects against someone who looks at the screen. The data of the page still holds the amounts, so it doesn't protect against someone who uses the browser.

## Forms

[ADR-0008](decisions/0008-forms-keep-their-key-and-their-text.md) has the reasons and the cases. `Form` of `app/forms/form.tsx` does what stands here for every form.

- **One key for each opened form**, for what takes an `Idempotency-Key` ([a form with a key](#a-form-with-a-key)).
- **One submission at a time** for every form. A second click while one is under way does nothing. For what takes no key, this is the only protection against a double click, so it holds from the first event on and not only once the button has changed. The button isn't disabled meanwhile, so the focus stays.
- **What is typed is kept** in the tab's `sessionStorage`, under the person and the form's address, with the key. It is removed when the form is saved or discarded, and when the button to sign out is pressed in any tab. It is restored after a reload, a sign-in and a restart of the server, and the form says so. A file can't be kept: it has to be chosen again.
- **The form's address** is its path and its query without `on`, `in` and `return_to`, which say where a person looks from, or `asset_registration` and `use_asset`, which carry a one-time catalog selection. So another date at the top leaves the text and the marks where they are. **There is one `Form` for each address**, because two of them would overwrite each other's draft. A page with several requests has one draft with a mark for each.
- **Nobody types before the draft is there.** Only the browser knows it, so until the page is hydrated the fields are disabled. After that they are controlled.
- **A version counts as sent before the request leaves.** The form marks it in the draft first, and only a definite answer about that version clears the mark. So a reload in the middle of a save, or a restart of this server, leaves a mark behind. A form that opens with a mark settles it before it offers anything else: with a key it sends the newest marked version again, without one it looks up the current state.
- **If the browser can't keep the text**, because its storage is full or blocked, the form says so, and what is typed stays on the screen. If it can't write the mark, nothing is sent: a reload would forget that the version was.
- **A save ends in the browser.** The action answers `saved` with the address to go to, and not with a redirect, because only the form can clear its draft. The shared `Form` removes the draft with its marks, and then goes there and replaces the form's entry in the history. So a reload or the back button sends nothing again. If the person has gone to another page before the answer, nothing leads them away from it, and that page asks for its data again. Actions of forms without a draft, such as signing out and hiding amounts, redirect.
- **If the session is gone when Save is pressed**, the browser is sent to sign in. That is no answer about the version, so its mark stays, and the form does after the sign-in what it does with every mark. With a key it finishes the save by itself, and says so. Without one it shows the text and the current state, and waits for the person.
- **Each form names the person it was opened by.** If another person has signed in since, the action refuses it.
- **What isn't on the screen isn't sent.** A field that the chosen kind has no use for, such as the country of an account that is no wallet, keeps its text in the draft, and the action leaves it out of the request.
- **A form that changes something sends only what was changed.** Beside each field its values have what the form showed there, under `_was.`, which `withWas` adds. `changedIn` takes each field that says something else than that, and each that says something else than a marked version has sent, because the ledger may have that one by now. So going back to the old value after a lost answer is sent too. A setting that another tab has changed meanwhile stays, if it wasn't touched here. An empty value is never sent, and if nothing differs, nothing is sent and the answer is `saved`. So a field for which the ledger has a value is required, by what the page was loaded with or by what a look-up has found.
- **Such a form shows what is there now in each field that nobody has changed**, neither the person nor a marked version (`inFields`). Otherwise an old value would pass for the present one, and choosing it again would send nothing. Without a mark the present value is what the page was loaded with. With one the page may have been loaded before the save, so it is what the look-up has found, which the route gives `Form` as `fieldsNow`. Until the look-up has answered, the fields are locked and as they were typed. What a marked version has sent stays in its field.
- **Two answers end a form for good:** `saved`, and `other_person`. Its fields leave the page. After the first a link leads on, in case another navigation came between. After the second a link loads the page anew for whoever is signed in, and the draft stays under the first person's ID.

**A form whose address takes no change any more**, such as the correction of a balance that was replaced, is `closed`: its fields are locked and Save is gone. A marked version is still looked up, because it may be what replaced it.

**A form without a key, once nobody knows whether a version was saved:**

| What is known | What the form offers |
|---|---|
| A look-up is under way | Nothing. The fields can be read and not changed. |
| The ledger couldn't be asked, or the submission ended without an answer | "Look again", and nothing else |
| What the ledger holds now | Each marked version with its own sentence, whether it is there, and what else is. The sentence of a change names only what that version sent, and one that sent nothing says so and claims nothing. The fields can be changed again. If a version that is there [says the same as the fields](#what-says-the-same), "It is saved, go back" is the main button, and "Save again anyway" stands beside it. Only a press of that button saves again, and Enter in a field does nothing. Otherwise Save. |

- Asset registration also requires "Save again anyway" when an identifier-free request matches a catalog entry after a lost response. The matching name and class leave the identity of the original registration uncertain.
- The look-up is a submission to the same action, which then only reads. So one code path answers after a lost answer and after a reload.
- A request that the ledger is still working on can be recorded a moment after it was asked. So the form says "now", and offers to look again. A person decides.
- `Form` sends with `useFetcher`, so the history has no entry for it. If another navigation begins meanwhile, React Router drops a redirect that comes as the answer. The submission then ends without one, and its mark stays.

### A form with a key

`Form` takes `keyed` in the place of `showCurrent`, and has one of the two. `keyed` has `showVersion`, which puts a version into words, and `another`, the names that the form after "Save and add another" keeps.

- **The key belongs to the draft.** It is a random UUID, made in the browser when the form opens, written with every write and restored with the text. It changes only after a success, or with Discard. A refusal, a change of the content and an unknown outcome keep it. A stored record without a valid key is none that the form has written. The action refuses a submission without a key, or with one that isn't a UUID, with `400`, and sends nothing.
- **A submission and the version that it sends have IDs of their own.** `_id` is new for every attempt, and the answer repeats it. `_version` is the ID of the marked version that is sent. For a first attempt they may be equal. An attempt that sends a marked version again takes a new `_id` and keeps the version, its values, its mark and the key.
- **A form that opens with a mark sends the newest marked version again**, and says that the interrupted save is being finished. The fields are locked meanwhile.

| Answer | What the form does |
|---|---|
| `saved`, also replayed | Clears the draft and goes to the operation. After "Save and add another" it opens a new form at the same address, with a new key and with the kind, the day and the account kept. Its note says that the entry before this one was saved, because it stays above the next entry, which may be refused or unknown. Otherwise the next page says "Saved", and after a finished save that it was finished and that there is one entry. |
| `saved`, for a version that was sent again while the fields [say something else](#what-says-the-same) | The same screen as `saved_before`, or the text would be lost |
| `saved_before`, of a version that [says the same](#what-says-the-same) as the fields | As `saved`: nothing new is there to save, such as `1300` where `1300.00` was saved |
| `saved_before`, otherwise | Shows that version in words beside the fields, which keep what was typed and are locked. No Save: it leads to the operation, or takes Discard. The marks stay, so a reload comes to the same screen. |
| `refused` | Clears the mark of this version. The reasons stand beside their fields. For a version that was sent again while the fields say something else, no reason stands beside a field: all of them stand at the top, with the version in words. |
| `unknown` | Keeps the mark, says that sending it again is safe, and offers Save |
| `unreachable` | Nothing was sent: clears the mark of this version |
| Any answer that says nothing about a version that was sent again: `unknown`, `unreachable`, `other_person`, none at all, or `identity_provider_unavailable` | Keeps the mark and the fields locked. "Try again" sends the same version under a new `_id`. It never says that nothing was saved. |

- **An earlier attempt stays open until an answer about its own version.** While one is, a refusal, an unreachable ledger and what stops the next save in the browser also say that it isn't known whether an earlier attempt was saved, and that sending again is safe. Nothing says that nothing was saved, also not after another person has signed in.
- **After `idempotency_key_reused`** the action sends the other marked versions, the newest first, under the same key, until the API repeats an answer. A `404`, `409` or `422` means that this version isn't the one. Anything else ends the search with `unknown`, so that "none of them" is said only after each had a definite answer.
- **A `403` of a version that is sent again, or searched for, names no version**, so its mark stays. The API checks access before it looks at the key.

### Adding an operation

`operations/new/:type` is one route with one `<Form>`, one draft and one key for every kind. `:type` says which kind is chosen when the form opens. From then on the kind is the value `type`. Choosing another kind carries the account and day across without navigating. With a draft and a key for each kind, a change from "Money in" to "Money out" after a lost answer would take a new key, and record both.

- **A kind is one object**, `Kind` of `app/forms/operations/kinds.ts`: its label, the paths of the request that it has a field for, its amounts, the field that a shortfall stands beside, what is required, the request that the values become, its fields, and a version in words. A step that adds a kind adds its file and its line in `KINDS`. A kind that isn't there yet isn't offered.
- **The request is made of the kind's own names, in a fixed order**, so that a version gives the same bytes after a reload.
- **The address can fill in** `account_id`, `asset_id` and `booked_on`. A kind maps those names to its own fields. Money in and out can name a currency by code. A transfer names an existing asset by ID. What the person doesn't have is left empty.
- **What the account held at the end of the day before** stands beside the form, from `GET /positions`. It is asked for once when the form opens, and after another account or day only by a button, because a date field reports each part that is typed. `operations/held` answers it, because account and day change while the person types, and the address and the draft must not.
- **If the session is gone when it asks**, the sign-in leads back to that route as a document, which redirects to the form by `safeReturnTo`.

### Recording a transfer's arrival

The account pages show the transit holding for the chosen day on both accounts named by its holder. Its link leads to the transfer's own operation and history. The operation offers **It has arrived** while its current facts leave the receipt date open.

The arrival form sends a keyed correction with its original revision number, the reason and the receipt date. The action takes replacement facts from the operation's current revision when it matches the form. It adds the receipt date and sends the entire replacement, including fees and named lots. The draft keeps the original facts for replay. If the operation has advanced since the form opened, the API can replay a saved correction under the same key or refuse the older expected revision. A stale refusal shows the current revision and receipt date when available, with the typed date and reason still on the form. If the page is reloaded while the draft is for an older revision and has no outstanding mark, Save stays closed and the form offers to apply the retained receipt date and reason to the latest pending revision under a fresh key.

### What says the same

Nobody may record a version again by only writing it another way. So `areSame` of `app/forms/values.ts` compares a version with the fields like this, for `Form` and `Rows` alike:

- **An amount goes by its decimal value**: "700", "7 00" and "700.00" are one amount. Only the paths in `amounts` are amounts, and a minus sign is part of one only with `signedAmounts`. Nothing is calculated.
- **An amount that can't be read goes by its characters**, such as "1,000", which could be two amounts.
- **Every other field goes by its characters.**
- **An operation compares the fields of its request.** Fields kept for an inactive choice and fee row identities belong to the draft. The order and number of fee rows still count.

### The asset catalog

`/assets` sends name and identifier filters to the ledger. The search fields preserve embedded line breaks in names and identifiers, including when the browser goes back. The ledger decides how identifiers match, as described in [Assets](https://github.com/sokol88-dap/portled-api/blob/main/docs/api.md#assets). Currency assets have a detail page. They are created as part of using a currency and have no catalog edit form.

An asset edit compares the submitted identifier values when restoring a draft and sends the whole list if it changed. Row keys are stored separately to keep each row’s identity when other rows are removed. A refusal points to the control with the scheme in its path. The ledger tells the UI which asset already owns a duplicate identifier.

Opening asset registration from an operation or a new balance records a one-time token and the destination control in the tab's draft. If the browser cannot store that draft, the entry stays open with its fields and the storage warning. Saving or choosing an existing asset returns to the form with the token and the asset in `use_asset`. The form accepts only a token matching the pending registration in that draft. It checks the caller's catalog, applies the selection to the destination, and consumes the token with the draft change. Leaving registration without a selection clears the pending token when the draft next opens. For a repeatable control, the draft uses the row's identity to find it.

When a look-up confirms that an asset registration or edit was recorded, an equivalent submission still requires explicit confirmation. The form compares the values sent to the ledger, including identifiers, independently of row keys. Ticker and contract fields preserve embedded line breaks in values and qualifiers.

### A page with several requests

`Rows` of `app/forms/rows.tsx` is for a page on which each row is a request of its own, such as `/rates/update`. It shares the draft, the marks, the checks and the answers with `Form`, and what stands above holds for it, except as follows.

- **One draft for the page** has what is typed, a row's under the row's key, the marks, and the versions that are saved.
- **The requests go one after the other.** Save takes the rows that have an amount. One submission is under way at a time, from the first event on, and each row is marked just before its own request leaves. So a row that was never sent has no mark.
- **A version is one row's values as they are sent**, with what is common, such as the day and the source, resolved for that row. Of what the draft has under a row, only its fields are taken. A look-up doesn't depend on what is changed afterwards.
- **A definite answer changes the draft in one write:** a save replaces the row's marks, and a refusal or "nothing was sent" clears the version's mark. A saved row has no fields any more and is never sent again, also after a reload. A row that is marked or saved stays on the screen though the list no longer has it.
- **A run stops** when a submission ends without an answer, as when the session is gone, when another person is signed in, when the ledger or Keycloak can't be reached, when a mark can't be written, and after signing out. The rest waits in the draft. A refusal or an unknown outcome of one row doesn't stop the others. A `403` or a `404` is a page, and only the mark of that row goes.
- **A marked row is looked up before it can be sent again.** If the ledger has a marked version and the row still says the same, Save leaves the row out, and only a button of its own sends it, with the day and the source as they are then. If the look-up fails, the row offers "Look again" and takes no change.
- **To [say the same](#what-says-the-same) goes by what belongs to the row:** its own fields, its own source among them. The common day and source are changed for the sake of other rows, so for them the version's own values count. They count as they are now only where the row has a source of its own, or the version had one.
- **What a row is about is in the values**, because one address has many rows. They come from the browser's storage, so the action checks them against the person's own assets and the API's list of currencies before it sends anything, and answers `404` if they name something else.
- **A number that was typed for one currency isn't taken in another.** If what a row is about has changed since it was typed, the row is empty.
- **The reasons of a refusal** stand beside the row's field or the common one, and what no field of the row has is listed with the row.
- **A person can add rows**, as on the page for new balances. What a row is about is in the draft from the moment it is added, so it survives a reload and a sign-in, and the page has its form also without any row. One thing has one key, so a currency is named by its code also once the person has an asset for it, and the request names it so: the API finds the asset, or makes it.
- **The draft lasts until "Done"**, which empties it.
- **The total follows what the ledger has.** A run changes something if a row is saved, or if the look-up after an unknown outcome finds it in the ledger. After such a run the page asks for its data again. It doesn't if the run stopped or the ledger gave no answer, and says instead that the total was read before the last save. A look-up by itself asks for the data again if it finds something.
- The wait for an answer goes by its ID. A submission that is posted right after another one can end before the page has heard of its answer.

## Response headers

| Header | Value |
|---|---|
| `Content-Security-Policy` | `default-src 'none'; script-src 'self' 'nonce-<random>'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; worker-src 'self'; form-action 'self' <origin of the issuer>; frame-ancestors 'none'; base-uri 'none'` |
| `Referrer-Policy` | `same-origin` |
| `X-Content-Type-Options` | `nosniff` |
| `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy` | `same-origin` |
| `Cache-Control` | `no-store`, except for `/static/` |

- **`Referrer-Policy: no-referrer` would break every form.** With it a browser sends `Origin: null` when a page posts a form ([Fetch](https://fetch.spec.whatwg.org/#origin-header)), and the gate refuses that.
- **`form-action` names Keycloak's origin**, because signing out is a form post that is redirected there, and Chromium applies the directive to the redirect.
- **No inline styles.** `style-src 'self'` blocks a `style` attribute in rendered HTML, so the linter forbids the `style` prop. Vite's `build.assetsInlineLimit` is `0`, so no asset becomes a `data:` URL.
- **The worker of pdf.js** gets the policy from its own response, so assets carry it too.
- The nonce is new for each response, and is given to `ServerRouter` and to `renderToPipeableStream`.
- **A route sets none of these headers.** React Router's adapter adds a route's headers to those of the gate, so both would be sent.
- **`routeDiscovery` is `initial`** in `react-router.config.ts`: a page names all routes. In its other mode React Router serves them at `/__manifest`, with a year in the cache.

**The development server** has a policy that differs in two directives, because Vite puts styles into the page by script and tells it about changes over a WebSocket:

| Directive | In development |
|---|---|
| `style-src` | `'self' 'unsafe-inline'` |
| `connect-src` | `'self' ws://<host of the public URL>`. Vite's `server.ws.server` is our own HTTP server, so no other port is needed. |

`app/.server/http/headers.ts` chooses it by `import.meta.env.DEV`, which Vite replaces with `false` in a build for production. `npm run build` sets `NODE_ENV=production` itself, because Vite would take another value from the shell. So the looser policy isn't in the build at all, whatever the environment says. A test searches the built server for `unsafe-inline`, and another starts it with `NODE_ENV=development`. Everything else, scripts included, is as strict as in the shipped server.

## Loopback only

This release runs on one PC and is opened on that PC. `PORTLED_UI_PUBLIC_URL` is an `http://` loopback URL (`localhost`, `127.0.0.1` or `[::1]`), and so is the issuer, but not at `[::1]`: its origin stands in `form-action`, where Chromium takes no IPv6 address, so signing out would be blocked on the way to Keycloak. **Anything else stops the start**, `https` included: a server that looks ready for the network and isn't would be worse than one that refuses. `PORTLED_UI_API_URL` and the back-channel address are `http://` with a loopback host or a name of one label without a dot, such as `portled-api`, so tokens never leave the machine.

The health check in the container calls `127.0.0.1` at `PORTLED_UI_LISTEN__PORT`, and sends the public URL's host as `Host`, so it passes the gate when the published port is another one.

**What the design for hosting has to add**, when Portled is opened from another device: a public URL with `https`, `Strict-Transport-Security`, cookies that are `Secure` and named with the `__Host-` prefix as [system ADR-0002](https://github.com/sokol88-dap/portled-platform/blob/main/docs/system/decisions/0002-portled-ui-is-a-backend-for-frontend.md) says, TLS to portled-api and to Keycloak without `allowInsecureRequests`, and what a TLS proxy in front needs: which forwarded headers are trusted, and `allowedActionOrigins` of React Router, which otherwise compares an `https` origin with an `http` address. None of it is built or prepared now.

## Configuration

Read once at the start, in `app/.server/config.ts`. A missing or wrong value stops the start, and the message names the variable and never quotes its value. An empty value counts as not given.

| Variable | Default | From step |
|---|---|---|
| `PORTLED_UI_PUBLIC_URL` | `http://127.0.0.1:3000`. No path, query or trailing slash. | 0.3 |
| `PORTLED_UI_LISTEN__HOST` / `__PORT` | `127.0.0.1` / `3000`. The image sets the host to `0.0.0.0`. | 0.3 |
| `PORTLED_UI_LOG_LEVEL` | `info`. Also `debug`, `warn`, `error`. | 0.3 |
| `PORTLED_UI_API_URL` | None. In Compose `http://portled-api:8000`. | 1.1.1 |
| `PORTLED_UI_OIDC__ISSUER` | None. In Compose `http://localhost:8080/realms/portled`. At `localhost` or `127.0.0.1`, with its path, and without a query, a trailing slash or `/.well-known/`. | 1.2 |
| `PORTLED_UI_OIDC__BACKCHANNEL_URL` | The issuer's origin. In Compose `http://portled-keycloak:8080`. | 1.2 |
| `PORTLED_UI_OIDC__CLIENT_SECRET` | None. Secret. | 1.2 |

Two or more settings of one concern share a prefix, `PORTLED_UI_<GROUP>__<FIELD>`, as in portled-api. The client ID, `portled-ui`, is a constant.

## Logs

JSON, one object a line, on standard output: `time`, `level`, `event`, `request_id`, and fields of the event.

| Event | Fields |
|---|---|
| `http.request` | `method`, `path` without the query, `status`, `duration_ms`. `status` is `null` if the browser left before an answer. |
| `api.request` | One for each request to portled-api that was sent or tried, once it is over, and so for a download at the end of the file: `method`, `route` as the contract writes it, `status`, `null` if none came, `failure`, `duration_ms`, and `reason`, the code of a refusal. `failure` is `no_connection`, `connection_lost`, `time_limit`, `cancelled` if the browser left, `unreadable` for a success that isn't JSON or isn't the whole file, or `null`. |
| `session.started` | None of its own |
| `session.renewed` | One for each renewal that didn't end the session, with the `request_id` of the request that began it. `why` is `null` for new tokens, and otherwise `unreachable`, `lost` or `rejected`, as in the table of [Renewing](#renewing): no connection, an answer that was lost, another refusal. |
| `session.ended` | `why`: `signed_out`, `replaced` by another sign-in of the same browser, `refused` by Keycloak, `not_accepted` by portled-api, or `expired`. No `request_id` if the sweep found it. |
| `error.unhandled` | `error`, its class, and `stack`, its frames, without the message, which may quote data. No `request_id` for a crash. |

Never logged: an amount, a name, a file name, text a person or a document wrote, a token, a cookie, and so the ID of a session, a header, a query string, a body. `log.ts` takes only the events of one type, `LogEvent`, so a new field is a change that a reviewer sees. `console` is forbidden by the linter. React Router's own logging is replaced by `handleError` and `onError` in `entry.server.tsx`.

- Each error is logged once, whether React or React Router reports it.
- A `404` or a `405` is no `error.unhandled`: the line of its request says it. Neither is what breaks off because the browser has left.
- A crash of the built server is logged as `error.unhandled`, and the process exits with 1. What fails before the server listens, such as a wrong configuration or a port that is taken, is printed on standard error with its message.

## Failure behaviour

| What fails | What a person sees | How |
|---|---|---|
| portled-api can't be reached | The frame, "The ledger can't be reached", and Try again. Never an old figure. | `ApiUnreachable`, thrown by a loader or the middleware as [`pageFailure`](#what-a-route-throws), and caught by the error page of the signed-in layout |
| PostgreSQL is down | The same as above. A change says that its outcome isn't known. | The API's `500`, which counts as unreachable for a read |
| It goes away while a form is open | The form as typed, and whether anything was sent | [Refusals](#refusals) |
| A double click | One request | One submission at a time, in every form |
| The same form sent again, or changed after a lost answer, where the API takes a key | One record. If an earlier version was saved, it is shown beside what was typed. | The key, and the versions marked in the draft |
| A reload, or a restart of portled-ui, while a save is under way | The form opens with "Finding out whether this was saved", and then shows the saved record, or the form as typed | The mark in the draft. With a key the version is sent again, without one the current state is read. |
| The answer to a change is lost | "It isn't known whether this was saved." With a key: send again. Without: what the ledger holds now. | `OutcomeUnknown` |
| Keycloak is down | An open session goes on, five minutes at most. Then "Signing in isn't possible now". | [Renewing](#renewing) |
| Signing in while Keycloak is down, also after it has worked before | "Signing in isn't possible now", and Try again. Never the browser's own error page. | [Signing in](#signing-in) |
| Signing out while Keycloak is down | "You are signed out here. Keycloak couldn't be told", what that means, and Try again. The session and all drafts are gone. | [Ending](#ending) |
| Signing out while another application shares Keycloak's session | Keycloak's question. Whatever the answer, the session here is over. | [Ending](#ending) |
| portled-ui restarts | One redirect through Keycloak. A half-filled form comes back as it was. | [Forms](#forms) |
| The session is gone when Save is pressed | One redirect through Keycloak. Then a form with a key finishes the save by itself and says so, and one without a key shows the text and the current state. | [Forms](#forms) |
| The object store is down | Uploading and opening files say so. Everything else works. | `503 object_store_unavailable` |
| The extractor is off | "Waiting to be read since 22 Dec." The interface can't know whether it runs, and doesn't guess. | `queued_at` |
| A page's own error | The error page with the time, which the browser adds after hydration. Nothing else on the page is lost to it. | An `ErrorBoundary` in the layout and in `root.tsx` |

## Waiting for an import

A list or a review with an import that is still being read asks again by itself, only while the tab is visible: after 5, 10, 20 and 40 seconds, then every minute. Ten minutes after the last click or key press it stops, says when it last looked, and offers to check again. A question renews the session, so without that end an open tab would keep one alive for ten hours.
