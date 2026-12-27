---
name: writing-typescript
description: The coding standard for TypeScript in portled-ui, for server code, routes, components, scripts and tests. Covers types at the boundaries, amounts and dates as strings, open enumerations, errors and async code. Use whenever you write, change or refactor a .ts or .tsx file.
---

# Writing TypeScript

The linter and the compiler enforce the general rules ([ADR-0003](../../../docs/decisions/0003-typescript-eslint-prettier-and-knip.md)). These are the ones they can't, or that agents get wrong here.

## Types

- **Types of the API are generated** from [the contract](../../../docs/architecture.md#the-contract). Never write one by hand, and never edit the generated file. A missing field means a newer contract, or a request to portled-api.
- **`Decimal`, `BusinessDate` and `Timestamp` are strings with a brand.** Only the generated types, `parseTyped`, `asDecimal` and the functions of `app/dates/` produce them. `isCalendarDate` makes a `BusinessDate` of a string from outside. Never cast to one with `as`. The exceptions stand in for the API's answer: a helper in a unit test, as in `tests/unit/amount.test.ts`, and the specimen.
- **What is in answers and in requests has two types**, `AccountKind` and `AccountKindInput`. Never cast from one to the other. A form offers the closed one.
- **An enumeration in an answer is open.** Each `switch` over `stage`, `reason`, `type` or `history_status` has a `default` that shows something general. No `assertNever` on values of the API: a newer API would crash the page.
- **A closed set of our own** is a union of string literals, and there `assertNever` is right. No `enum`: Node.js runs these files by removing types only.
- **A field of no fixed form**, such as the `payload` of a revision, is `unknown` all the way down. Check each value and leave out what isn't recognised, as `app/.server/screens/stated.ts` does. Never cast it.
- **`null` means what the API says it means**, unknown or none, and gets a text of its own. Never turn it into `"0"` or an empty string with `??`.
- `any` and `as` need a reason in a comment. What comes from `FormData`, a query or `sessionStorage` is `unknown` until a function has checked it.

## Amounts and dates

- No arithmetic, no comparison of size, no conversion. The linter knows `Number()` and `parseFloat`. It doesn't know `a < b`, `a - b` after a cast, `sort()` on amounts, or `reduce` to a total. Don't write those either.
- Whether an amount is zero or negative: `isZero`, `isNegative`. Whether two are equal: `same`, because `"5"` and `"5.00"` are.
- Never `new Date("2026-10-31")`. Use the functions of `app/dates/`. "Today" is `todayInUtc()`, on the server only, and is passed down. The one exception is an event handler in the browser that asks whether the day it was given is over, as in `<Frame>`: a page can be open past midnight. Never while rendering. A moment of the API is a `Timestamp`, and `now()` makes one.

## Functions and modules

- Names come from the glossary in `docs/README.md` and from the API. An amount that is held is a `quantity`, and its worth a `value`.
- No barrel files (`index.ts` that re-exports). They pull server code into the browser's bundle.
- Import types with `import type`. `import { type X }` still loads the module, so the test of the source layout counts it as a value. A value imported from `app/.server/` outside a loader, an action, a middleware or `headers` breaks the build.
- No state in a module, except the sessions, the sign-ins under way, the configuration, ours and Keycloak's, and the API's lists of currencies and countries. In the browser `app/forms/drafts.ts` knows for its one page that somebody has signed out. In a server a module's variable is shared by all people.
- Comments say why. The names say what.

## Errors and async

- Await every promise, or return it. Independent calls go into one `Promise.all`.
- What a call can end in are classes: `ApiRefused`, `ApiUnreachable`, `OutcomeUnknown` and `SessionEnded` of the API client, and `NoTokenNow` of the session. Catch the one you can handle, and let the others through. Never catch everything to make a page render.
- An error's message may hold data. Never log it, and never show it.

## After writing

```bash
npm run format
npm run lint
npm run typecheck
npm run unused
npm run test:unit
```
