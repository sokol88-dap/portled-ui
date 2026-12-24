# Vision

- **Agreed with:** user
- **Date:** 2026-12-24

portled-ui is the web interface of Portled. It shows people what they own, in every country and currency, and lets them follow any number down to the record behind it.

## Who it is for

A few people whose money sits in several countries, currencies and kinds of account: banks, term deposits, brokers, pension funds and their own crypto wallets. Each person signs in and sees only their own portfolio. In the first release they use it in a browser on the PC that runs Portled.

## What the first release does

In order of importance:

1. **See everything on any date.** Pick a date and see every holding, grouped by country, institution, kind of account or currency, each in its own units and in the display currency, with a total and the part of it that is available.
2. **Ask why.** Open any holding to see the operations that make it up, and the excerpt of the statement that supports each one.
3. **Set up and record by hand.** A person who starts with nothing is led from the display currency to a first account with a known balance. After that they can enter every kind of operation that portled-api accepts, and balances from statements.
4. **Compare and correct.** Each account shows where a statement and the ledger disagree, and by how much. A correction or a void asks for a reason and keeps the earlier version in view.
5. **Complete the total.** The rates and prices that keep a total partial are listed, with what each one holds back, and can be entered there. Every rate in use shows its date.
6. **Record a statement.** Upload a file, decide the items that need a decision, and record the whole file at once. For a PDF, the page is shown with the cited place highlighted. For a spreadsheet or CSV file, the cited rows are shown as text. The original can always be downloaded. Consent to use an external model is asked before the first upload.

Every screen works on a phone's width, one thing at a time.

## What it leaves out

- A calendar that shows which months of which account a statement confirms. It is the first addition after the release.
- Automatic exchange rates and prices, and after them a chart of value over time.
- Opening it from another device. That needs HTTPS, an address and a place to run, and is designed separately.
- A second language. The interface is in English, with all of its text kept apart from the code.
- A full view of spreadsheets.
- Shared portfolios, and managing people. An administrator invites people in Keycloak.

## How it looks and feels

Quiet and dense, like a well-kept ledger. It follows the system's light or dark mode. Numbers line up and are never rounded without saying so.

- A number says how well it is known: matched by a statement, only calculated, taken from an older statement, or unknown. A partial total always says that it is partial, and what is missing.
- The chosen date and currency hold on every screen that shows amounts.
- An entry that the ledger refuses keeps what the person typed, and the reason stands beside the field.
- Only what needs a decision asks for attention. Restricted or old amounts are facts, not warnings.
- One button hides all amounts, for when someone else can see the screen.

## How we know it works

- A new person gets from their first sign-in to a correct total without reading any documentation.
- Any holding on the assets screen leads to its operations, and to the statement excerpt where there is one, in two clicks. A total leads to its holdings.
- Recording a reviewed statement never creates anything twice, also after a lost connection or a second click.
- No screen ever shows a partial, old or unknown amount as if it were complete and current.
- Nobody can reach another person's data through the interface, and the browser never holds an access token.
