# ADR-0004: Native HTML elements and CSS Modules, no component library

- **Status:** Accepted, 2026-12-24
- **Impact:** routine
- **Decided by:** architect

## Context

The screens are tables, forms and lists. They have to work with a keyboard, with a screen reader and at 360 px, in a light and a dark scheme, under a content security policy without inline styles. The first rendering comes from the server.

What the approved screens need, and what HTML has for it:

| Need | Element |
|---|---|
| Choosing an account, an asset, a currency, a country | `<select>` with `<optgroup>`. Typing jumps to an entry, and a phone shows its own list. |
| A date | `<input type="date">`. Its value is `YYYY-MM-DD`, with no time zone. |
| Grouping, kind of operation, tabs | Links and radio buttons: the choice is in the address or in the form |
| A question before something can't be undone | `<dialog>` with `showModal()` |
| More on demand | `<details>` |

Accounts and assets are a few dozen at most.

## Decision

- **No component library.** `app/components/` wraps native elements with our look, label, hint and refusal.
- **CSS Modules**, one beside each component, and custom properties for colours, type and spacing in `app/styles/tokens.css`. Light and dark come from `light-dark()` with `color-scheme: light dark`, so the page follows the system and needs no script.
- System fonts. No icon font: the few icons are SVG files.
- **A widget that HTML doesn't have**, such as a list that filters while one types, is taken from `react-aria-components` when a step can't do without it, in a new ADR. It is never built by hand from `<div>`s. That step also has to show that it works under the policy, because its server rendering uses `style` attributes.

## Consequences

- No dependency in the browser but React, React Router and, for one screen, pdf.js. Links and reading work before the page is hydrated.
- A date field looks as the browser and its language show it. The page writes the date in words beside results, so there is no doubt about the order of day and month.
- A `<select>` with 170 currencies is long. The person's own currencies come first, in a group of their own.
- The look of an open `<select>` and of the calendar is the browser's.

## Alternatives considered

- **`react-aria-components` 1.23** for everything. The best accessible widgets for React, and the ones to take first when one is needed. For what these screens need it replaces elements that already work, adds client code to each form, and sets inline styles in its server rendering.
- **Tailwind CSS 4.** Agents know it well. It adds a build step and long class lists, and the few rules that keep numbers aligned and quiet are easier to review in one stylesheet for each component.
- **shadcn/ui or Radix.** Copied or imported components on the same ground as above.
