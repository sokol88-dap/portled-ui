# ADR-0005: Amounts and dates are strings with types of their own

- **Status:** Accepted, 2026-12-24
- **Impact:** routine
- **Decided by:** architect

## Context

The API sends amounts as decimal strings with up to 18 places, and totals with more. A JavaScript number holds about 16 digits. A date is a day on a statement, without a zone, and `new Date("2026-10-31")` is a moment that is another day west of Greenwich. Both mistakes look right in a test with small numbers on a developer's machine.

Valuing, adding and comparing with a rule are portled-api's ([system architecture](https://github.com/sokol88-dap/portled-platform/blob/main/docs/system/architecture.md)), so the interface has no reason to calculate.

## Decision

- **Three branded types**: `Decimal`, `BusinessDate` and `Timestamp`. At run time they are strings. Generated types use them, and so do the components that show them. A plain string doesn't fit.
- **`app/amounts/`** has `format`, `isZero`, `isNegative`, `same` and `parseTyped`, all on characters. There is no `add`, no comparison of size and no conversion. `format` groups digits, pads to the minor units if it is given them, and never drops a digit that isn't zero.
- **`app/dates/`** has `formatDate`, `isCalendarDate`, `daysBetween`, for "49 days old", and `todayInUtc`. Calculations go through `Date.UTC` with year, month and day.
- The linter forbids the ways to make a number or a `Date` elsewhere ([ADR-0003](0003-typescript-eslint-prettier-and-knip.md)).
- Order on the screen is by name or date, never by size, because that would need a comparison.
- Text and amounts are in English notation: `2,000.00`, `31 Oct 2026`. Month names come from the catalog.

## Consequences

- No amount can change on its way, and a review sees at once when someone tries to calculate.
- Whatever needs a sum has to come from the API. That is a request to portled-api, and not a helper here.
- `a < b` on two amounts compiles, because they are strings. The reviewer looks for it.

## Alternatives considered

- **A decimal library.** It would make calculation safe, and with it possible. The rule is that there is none.
- **`Intl.NumberFormat` with strings.** It takes decimal strings exactly in current engines. It rounds unless told otherwise, and its digits for a currency differ from ISO 4217 in places. Twenty lines on characters are easier to prove.
- **`Temporal.PlainDate`.** The right type for a business date. The interface reads, shows and sends dates, and a string does that without a conversion.
