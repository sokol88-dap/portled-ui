---
name: calling-the-api
description: Rules for server code in portled-ui that calls portled-api or Keycloak or touches sessions, tokens, cookies, file streams or logs. Covers renewal, repeats, timeouts, unknown outcomes, uploads and downloads, and what must never reach the browser or a log. Use when changing anything in app/.server, adding a call to the API, or working on signing in, uploads or downloads.
---

# Calling the API

The behaviour is defined in [architecture.md](../../../docs/architecture.md#sessions), under Sessions and Calls to portled-api, and the time limits in the [contracts](https://github.com/sokol88-dap/portled-platform/blob/main/docs/system/contracts.md#failures).

## Adding a call

1. Find it in [the contract](../../../docs/architecture.md#the-contract). Its method, path, parameters and types come from there. `Calls` in `app/contract/api.ts` names it by the method and the path without `/api/v1`, such as `"GET /accounts/{account_id}"`, and so do the client and the stand-in.
2. Add one function to the API client's module of its resource, such as `portfolio.ts` ([source layout](../../../docs/architecture.md#source-layout)), that takes a `CallerApi` first and names its kind: `read`, `change`, `upload` or `download`. The kind decides time limits and repeats. Never set them in the call. The one exception is in the [table](../../../docs/architecture.md#calls-to-portled-api): a commit is a change that may take longer. The compiler refuses a file and a commit as a `read` or a `change`. `upload` and the commit aren't there yet: the step that needs one adds it to `client.ts`, and to `leaving` in `app/routes/signed-in.tsx`, which gives a route each kind.
3. Take and return the generated types. A list with `next_cursor` returns the page. A cursor holds no filter and belongs to its order, so send `order` and every filter again with it, `include_voided` too. Never fetch "all" in a loop without a limit.
4. Test it in the server layer against `StandInApi`.
5. A question that several people share, as for the [lists that are kept](../../../docs/architecture.md#lists-that-are-kept), takes no `request.signal`, and shares only `ApiUnreachable`. Any other failure is about the person whose token was used, so whoever waits asks again. Nothing about a person is ever shared or kept.

There is no function that takes a path, and nothing in this repository names `/internal/v1`.

## Tokens and sessions

- Only the identity code sees a token ([source layout](../../../docs/architecture.md#source-layout)). A `Caller` has none, no log has one, and no error carries one.
- **A refresh token is sent once in its life.** One renewal at a time for each session, and all others wait for the same promise, which is stored before the first `await`. Only `SessionTokens` in `app/.server/identity/renewal.ts` renews. Never repeat a renewal whose answer was lost: Keycloak ends a session whose refresh token comes twice.
- `sessionOf` gives routes a session without its tokens. Only signing out gets the refresh token: `Sessions.end` gives the session, and `giveUp` of its tokens waits for a renewal and gives what is left to revoke.
- Tell three failures apart: Keycloak refused (the session ends), no connection was made (keep everything), the answer was lost (the refresh token is spent, the access token still works).
- **A renewal counts as not sent only if no connection to the token endpoint was made**, which the socket's event `connect` tells. Never decide it by an error's code. A failure to fetch the keys comes after the refresh token was used.
- Keycloak is called with `node:http` on a new connection each time ([why](../../../docs/architecture.md#two-addresses-of-keycloak)). Never with `fetch` or a pool.
- A loader or an action never handles `SessionEnded`. The `api` of the caller, which the middleware of the layout makes, ends the session and leads to sign in.
- Repeat a request after `401` once, with a renewed token. Never an upload: its body is gone.
- **Before the browser is sent to Keycloak, ask whether Keycloak answers**, with two seconds, for signing in and for signing out. A configuration found earlier proves nothing.
- Signing out: delete the session, revoke the refresh token with `tokenRevocation`, then the end-session endpoint. Never an `id_token_hint`.
- The discovery document gives the revocation endpoint at the public address. The server can't reach that, so every call to Keycloak goes through the `customFetch` that maps it.
- Nothing here has TLS, so `openid-client` runs with `enableNonRepudiationChecks`. Never take it out.
- Compare times with the clock that is passed in, so that a test can move it.

## Results of a call

- **A read or a download** that gets no usable answer is `ApiUnreachable`, whatever the cause: no connection, a lost one, a time limit, any `5xx` but a `503` with a reason. A read never has an unknown outcome.
- **A change** is `ApiUnreachable` only if nothing was sent. The client notes whether undici began to write the request. **Never decide it by an error's code**: `EAI_AGAIN`, `EHOSTUNREACH` or an `AggregateError` are as good as `ECONNREFUSED`, and a time limit can end a call before there is a connection. Everything later is `OutcomeUnknown`: `ECONNRESET`, a time limit, those `5xx`. The person reads "nothing was saved" for the one, and must not for the other.
- Only a read is repeated, once, after a failed connection. `fetch` repeats a request by itself after a `421`, so the client stops that.
- **`NoTokenNow`**, for a read and a change: Keycloak can't be reached for a new token. Nothing was saved and the session stays, so never send the person to sign in for it. The token source throws it, and the client passes it on as it is.
- An error of undici goes no further than the client: it may quote an answer. The log has the kind of failure.
- `reason` of an `ApiRefused` is `null` if the answer wasn't the API's envelope. Show the general sentence then.
- Words come from `reason`, never from `message`.

## Files

- **Upload:** pass `request.body` on with its `Content-Type`, and count bytes on the way: ours is the limit of the whole body, the API's that of the file. No `formData()`, no `arrayBuffer()`, no temporary file. Ask for a token with at least 150 seconds left first.
- **Download:** `download` answers once the first byte is there, so a failure until then is a page. It takes the `size` that the import states, and accepts only a `200` with exactly so many bytes: a stream that ends cleanly may still be short. Return its `body` as a stream, and never leave one unread: `cancel()` it. If it fails later, the answer has to break off, so never catch that error to end it. Ask for whatever else the answer needs before it. Set `Content-Disposition: attachment` and the content type ourselves, and take only the content types we know from the API. The gate has already set `nosniff` and `no-store`: set again, they would be sent twice.
- A file name in a header is encoded (RFC 8187). It comes from a third party.

## Logs

Use `log(event)` with a type of `LogEvent`. IDs, codes, durations and routes as the contract writes them may be logged. An amount, a name, a file name, a token, a cookie, a query, a body or an error's message never. A new event gets a line in the table of [architecture.md](../../../docs/architecture.md#logs).
