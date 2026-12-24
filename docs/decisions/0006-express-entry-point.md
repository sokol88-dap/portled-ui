# ADR-0006: Our own Express entry point in front of React Router

- **Status:** Accepted, 2026-12-24
- **Impact:** routine
- **Decided by:** architect

## Context

React Router's own server, `react-router-serve`, serves a build with one command. Here every response, also an asset, a `404` and an error, needs security headers. Every request needs a check of `Host`, and every change a check of `Origin`. The log must not contain a query string.

- Middleware of React Router runs for matched routes only, not for assets, a `404` or a `405`.
- `react-router-serve` logs with `morgan`, whose lines contain the query, and has no place for a check in front of it.
- React Router's own check of `Origin` covers UI routes only.
- The sessions live in memory. If they were created in two bundles, half of the requests would not find them.

## Decision

- `server/app.ts` is an **Express 5** application that runs [the gate](../architecture.md#the-gate) and then `createRequestHandler` of `@react-router/express`, as React Router documents for a server of one's own. It is the input of Vite's SSR build, so the gate, the sessions and the routes are one bundle.
- `server.ts` starts it, in production from the build, in development through Vite in middleware mode. Node.js runs it without a build step.
- `trust proxy` stays off, and `X-Powered-By` too.
- No compression: the browser is on the same machine.
- `SIGTERM` stops accepting, lets requests finish for ten seconds, and exits.

## Consequences

- One list of functions shows everything a request passes, and one test file checks it.
- Express is a dependency of the running service, with `@react-router/express`.
- In development a change of server code makes a new session store, so one signs in again.

## Alternatives considered

- **`react-router-serve`.** No code of our own, but without the gate.
- **Hono.** Smaller, on web standards. React Router has no official adapter for it on Node.js.
- **`node:http` alone.** One dependency less, with serving assets, ranges and paths to write and secure ourselves.
