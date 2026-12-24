# ADR-0007: Four test layers, with stand-ins that speak HTTP

- **Status:** Accepted, 2026-12-24
- **Impact:** routine
- **Decided by:** architect

## Context

The risky parts of this service lie between processes: a renewal that two requests need at once, a stream that must not be held, a policy that a browser enforces. A mock inside the process would replace just the part that can fail. portled-api and Keycloak are too heavy to start for each test, and some of their failures can't be produced on demand.

## Decision

| Layer | Runs | Neighbours |
|---|---|---|
| **Unit** | Functions, in Vitest | None |
| **Server** | The built server as its own process, called over HTTP by Vitest | Stand-ins |
| **Browser** | The built server in Chromium, with Playwright and axe | Stand-ins |
| **End to end** | The image in Compose, with Playwright | The real portled-api, Keycloak and stores, at a pinned commit |

- **The stand-in for portled-api** is an HTTP server in `tests/support/`. A test tells it what to answer to which call. It checks each request and each answer against the contract file with Ajv, and a violation fails the test. It has no accounting of its own: it returns what the test gave it.
- **The stand-in for Keycloak** is an HTTP server too. It signs real tokens with a key made for the run, rotates refresh tokens, and can refuse, hang or break off. It serves its discovery document as Keycloak does with a dynamic back channel.
- Each worker starts its own server and stand-ins on free ports, so tests run in parallel. A test signs in as a new person.
- **End-to-end tests are few**, one for each journey. They run in the CI job `image`.

[testing.md](../testing.md) describes each layer.

## Consequences

- What the tests run is what ships, including the headers, the bundle and the hydration.
- The server and browser layers need a build first, about half a minute.
- There are no component tests in a simulated DOM. A component's logic is a function with a unit test, and its behaviour is tested in a browser.

## Alternatives considered

- **Mock Service Worker 3.** It intercepts requests inside a process. The server under test is another process, and timeouts, broken connections and streams have to be real.
- **jsdom with Testing Library.** Quick, but without layout, focus rules, native date fields or the content security policy, which is most of what these screens can get wrong.
- **Only end-to-end tests.** Every refusal of portled-api would need its own data in a ledger.
