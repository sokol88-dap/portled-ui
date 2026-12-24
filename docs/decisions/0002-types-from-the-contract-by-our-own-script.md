# ADR-0002: Types come from the contract, by a script of our own

- **Status:** Accepted, 2026-12-24
- **Impact:** routine
- **Decided by:** architect

## Context

System [ADR-0004](https://github.com/sokol88-dap/portled-platform/blob/main/docs/system/decisions/0004-public-api-contract-file.md) gives this service `docs/contracts/portled-api-v1.json`, an OpenAPI 3.1 document that FastAPI generates. Its types have to reach TypeScript. What this service needs beyond plain types:
- A decimal string, a business date and a moment are all `string` in the contract. They must be three different types here, so that a text can't be shown as an amount ([ADR-0005](0005-amounts-and-dates-are-strings.md)). The contract tells them apart, by `pattern` and `format`.
- An enumeration in an answer has to stay open, because the API may add a value. One in a request has to be closed.
- The calls themselves have rules that no generator knows: renewing a token, what may be repeated, a stream that can't be. So only types are wanted, no client.

State of the generators on 2026-12-24:

| Generator | Version | State |
|---|---|---|
| `openapi-typescript` | 7.13.0 | No updates since 2026-09-19, security fixes included |
| `@hey-api/openapi-ts` | 0.99.0 | Last release 2026-09-30, before 1.0. Works with TypeScript 6, not with 7. |
| `orval` | 8.55.0 | Active. 20 direct dependencies, among them clients for nine libraries. |
| `kubb` | 5.43.0 | Active. A platform of plugins with its own studio. |
| `swagger-typescript-api` | 13.15.0 | Active. Templates, with Swagger 2 behind them. |

## Decision

`scripts/generate-api-types.ts` reads the contract and writes `app/contract/api.ts`. It depends on nothing but Node.js. It produces types only: each schema, and for each operation its parameters, its body and its answers by status.

- It knows the constructs that the contract uses: objects with required and optional properties, `$ref`, `enum`, `const`, arrays, `anyOf` with `null`, `oneOf` with a discriminator, free-form maps, and strings by `pattern` and `format`.
- **It stops with an error at any keyword or shape it doesn't know.** It never writes `any` or guesses.
- Strings with a decimal pattern become `Decimal`, `format: date` becomes `BusinessDate`, and `format: date-time` becomes `Timestamp`.
- An enumeration reached from an answer is open, `"a" | "b" | (string & {})`. One reached from a request is closed. **A schema that is reached from both, such as `AccountKind`, gets two types**: `AccountKind` for answers and `AccountKindInput` for requests, and so does every schema that contains it. The field that tells the variants of a union apart stays closed in both, or TypeScript couldn't tell them apart. Code has a `default` for an unknown one all the same.
- An operation's `facts` are an answer that goes back as a request. One function turns the one type into the other, unchanged, and says why it may.
- The generated file is committed. `scripts/checks` runs the script with `--check` and fails when the file differs.

The answers aren't validated while the service runs. The stand-in for tests validates every request and answer against the contract, and the end-to-end tests run against the real API ([ADR-0007](0007-test-layers-and-stand-ins-over-http.md)).

## Consequences

- No generator is in the supply chain, and the types say what a string means.
- The script is ours to maintain: a few hundred lines. A new construct in the contract stops the build until someone adds it, with a test. That happens when a newer contract is copied, and never by surprise.
- If the script grows past what one person can read in a sitting, this decision should be looked at again.

## Alternatives considered

- **`@hey-api/openapi-ts`.** The most used generator that has a TypeScript plugin alone. It is before 1.0, hasn't been released for three months, and its types for decimals and dates would need transformers, which are more code than the script's own mapping.
- **`orval` or `kubb`.** Maintained, and built to generate clients and hooks that this service can't use.
- **Validation with zod at run time.** It would catch an API that breaks its contract. portled-api tests its contract against its code, and a second description of each answer would cost more than it finds.
