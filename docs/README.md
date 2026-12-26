# portled-ui documentation

The design and the build plan of portled-ui, the web interface of Portled. The [vision](vision.md) says what people get from it. These documents say how, in what order, and why. What concerns several services is in [portled-platform](https://github.com/sokol88-dap/portled-platform/tree/main/docs/system).

## Status

| Stage | What a person can do afterwards | Status |
|---|---|---|
| 0. Foundation | Nothing yet: rules, checks, server, image and basic components | Not started |
| 1. Signing in | Sign in, sign out, and see a plain list of what they hold | Not started |
| 2. Seeing and asking why | See everything on any date, follow a number to its excerpt, complete a partial total | Not started |
| 3. Recording by hand | Start from nothing, enter everything, and correct it | Not started |
| 4. Statements | Upload, review and record a statement | Not started |
| 5. Release | All of it on a phone's width or with a keyboard, from the README | Not started |
| 6. After the release | The statement calendar | Deferred |

Update a row when every step of its stage passes its Done when in CI.

## Reading order

| # | Document | Read it to learn |
|---|---|---|
| 1 | [vision.md](vision.md) | Who it is for, what the first release does and leaves out, and how we know it works. Agreed with the user. |
| 2 | [mockups/screens.html](mockups/screens.html) | The screens that the user approved, one tab each. The idea is fixed. Colours and exact layout are not. |
| 3 | [architecture.md](architecture.md) | Components, source layout, the path of a request, sessions, calls to the API, amounts and dates, forms, headers, configuration, logs, failures |
| 4 | [testing.md](testing.md) | The four layers, what is real and what is replaced in each, the rules, and how to run them |
| 5 | [operations.md](operations.md) | Starting, stopping and upgrading with Docker, the logs, a demo portfolio to look at, the network shared with portled-api, and what is pinned |
| 6 | [development-plan.md](development-plan.md) | The steps, and what done means for each |
| 7 | [build-prompts.md](build-prompts.md) | The prompt for each step, with the skills it follows, and the prompts for shipping, reviews, CI and stage gates |
| 8 | [AGENTS.md](../AGENTS.md) | The standing rules, the skills by kind of work and by tool, and the checks |

[contracts/](contracts/README.md) holds the copy of portled-api's contract. `handoff.md` joins with step 5.2.

## Architecture decision records

Four decisions of the system bind this service. Three are critical: [the stack](https://github.com/sokol88-dap/portled-platform/blob/main/docs/system/decisions/0001-typescript-react-router-for-portled-ui.md), [signing in on the server with tokens in memory](https://github.com/sokol88-dap/portled-platform/blob/main/docs/system/decisions/0002-portled-ui-is-a-backend-for-frontend.md), and [its own image and Compose project](https://github.com/sokol88-dap/portled-platform/blob/main/docs/system/decisions/0003-each-service-ships-its-own-deployment.md). One is routine: [the API's contract as a file](https://github.com/sokol88-dap/portled-platform/blob/main/docs/system/decisions/0004-public-api-contract-file.md). These are the ones of this service. All are routine but 0008, where the user decided that typed text is kept in the browser tab:

| ADR | Decision |
|---|---|
| [0001](decisions/0001-npm-exact-versions-no-install-scripts.md) | npm, exact versions that are a week old, and no install scripts |
| [0002](decisions/0002-types-from-the-contract-by-our-own-script.md) | Types come from the contract, by a script of our own that stops at what it doesn't know |
| [0003](decisions/0003-typescript-eslint-prettier-and-knip.md) | typescript-eslint with type information and rules of our own, Prettier, knip |
| [0004](decisions/0004-native-elements-and-css-modules.md) | Native HTML elements and CSS Modules, no component library |
| [0005](decisions/0005-amounts-and-dates-are-strings.md) | Amounts and dates are strings with types of their own, and nothing calculates |
| [0006](decisions/0006-express-entry-point.md) | An Express entry point of our own in front of React Router |
| [0007](decisions/0007-test-layers-and-stand-ins-over-http.md) | Four test layers, with stand-ins for portled-api and Keycloak that speak HTTP |
| [0008](decisions/0008-forms-keep-their-key-and-their-text.md) | A form keeps one key and its text until it is saved |
| [0009](decisions/0009-pdf-pages-on-a-canvas.md) | PDF pages are drawn on a canvas by the core of pdf.js |

**Writing a new one.** The header and the sections are in the skill `writing-docs`. Never rewrite an accepted ADR. Add one that supersedes it.

## Glossary

Words of the ledger mean what portled-api's [glossary](https://github.com/sokol88-dap/portled-api/blob/main/docs/README.md#glossary) says. These are the ones this interface adds or shows in other words.

| Term | Meaning |
|---|---|
| **Holding** | A quantity of one asset at one account, or on its way between two. The API's position. |
| **Quantity / value** | How much is held, in its own unit / what that is worth in the chosen currency. The API gives both. |
| **How well a number is known** | Matched by the statement of a day, only calculated, from an older statement, starting balance not known, or not known at all. |
| **Starting point** | On the screen, the balance from which the ledger counts. The API's opening. |
| **Statement balance** | A balance that is compared with the ledger. The API's snapshot with the purpose `statement`. |
| **On its way** | Sent from one account and not yet received at the other. The API's transit. |
| **Partial** | A total that lacks the value of at least one holding. |
| **Ready / needs you** | An item of a statement that can be recorded as proposed / one that needs a decision. The API decides which. The API's clear. |
| **Record** | On the screen, what a person does with a reviewed statement. The API's commit. |
| **Chosen date** | The day at whose end everything on the screen is shown, `on` in the address. A business date, without a time zone. |
| **Chosen currency** | The currency in which values are shown, `in` in the address. |
| **Frame** | What stands around every screen of a signed-in person: the navigation, the chosen date and currency, hiding amounts, their name, and signing out. |
| **Panel** | A screen beside another one, or in its place where there is no room for both. It says why a holding is what it is. |
| **Gate** | What every request passes before React Router sees it: request ID, headers, `Host`, `Origin`. |
| **Caller** | The signed-in person, as a loader or action sees them: their name, their ID and the API bound to their session. Never a token. |
| **Draft** | What a person typed into a form and hasn't saved, with the form's key, in the tab's `sessionStorage`. |
| **Mark** | In a draft, the note that a version was sent and that no definite answer has come yet. |
| **Key** | The `Idempotency-Key` of an opened form. |
| **Unknown outcome** | A change was sent and no answer came, so nobody knows whether it was saved. |
| **Stand-in** | A server for tests that takes the place of portled-api or Keycloak over real HTTP. |
| **Specimen** | A page with every basic component in every state, in a build of its own. |

## Sources

No text of the community agent catalogs was taken over. The topics of `react-specialist`, `typescript-pro` and `accessibility-tester` in [awesome-codex-subagents](https://github.com/VoltAgent/awesome-codex-subagents) were compared with the skills.
