# ADR-0003: typescript-eslint with type information, Prettier and knip

- **Status:** Accepted, 2026-12-24
- **Impact:** routine
- **Decided by:** architect

## Context

Agents write this code, and a rule that a tool checks costs no review. Several rules here aren't in any preset: no number made from an amount, no text outside the catalog, no `style` prop. Others need the types, above all a promise that nobody awaits, which in a server is an unhandled rejection.

## Decision

- **ESLint with typescript-eslint**, the presets `strictTypeChecked` and `stylisticTypeChecked`, with `projectService`, and `eslint-plugin-react-hooks`.
- **Rules of our own through `no-restricted-syntax` and `no-restricted-imports`**, which need no plugin. Each has a message that says what to do instead:

  | Forbidden | Where it is allowed |
  |---|---|
  | `Number(…)`, `parseFloat`, `parseInt`, `BigInt(…)`, `Number.parse…`, a unary `+` | `app/pdf/`, `app/.server/config.ts`, `scripts/`, `tests/` |
  | `toFixed`, `toLocaleString`, `Intl.NumberFormat`, `Intl.DisplayNames` | nowhere |
  | `new Date(…)` with an argument, `Date.parse` | `app/dates/`, `app/.server/`, `tests/` |
  | Text with letters in JSX, or as a literal in `aria-label`, `title`, `alt` or `placeholder` | nowhere |
  | The `style` prop, `dangerouslySetInnerHTML` | nowhere |
  | `useEffect` that calls `fetch` | nowhere |
  | `console` | `scripts/`, `tests/e2e/` |

- **Prettier** formats code, styles and JSON, with its defaults. Documents are left out: their layout is written by hand.
- **`knip`** reports files, exports and dependencies that nothing uses, which is the rule "No unused code" of `AGENTS.md` as a check.
- **`tsc`** checks the types, after `react-router typegen`. `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax` and `erasableSyntaxOnly` are on, the last so that Node.js can run scripts as they are.
- TypeScript stays on 6.0 until typescript-eslint takes a newer one: 8.77.0 accepts versions below 6.1.

## Consequences

- One linter reads the types once for all rules. It takes seconds, not milliseconds, and the hook has a minute.
- An exception is a line in `eslint.config.js` with a reason, and not a comment in the code.
- Accessibility isn't linted. `eslint-plugin-jsx-a11y` 6.10.2 doesn't accept ESLint 10, and axe checks the rendered page, which finds more.

## Alternatives considered

- **Biome 2.6** alone. One fast tool for linting and formatting. Its rules use its own type inference instead of the compiler's, and its authors measured at its release that the rule for floating promises finds about three quarters of what typescript-eslint finds.
- **Biome for the format, ESLint for the rest.** Prettier does the same, and agents know its output.
