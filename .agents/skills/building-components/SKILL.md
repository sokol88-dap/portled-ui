---
name: building-components
description: How to build screens and components in portled-ui that work with a keyboard, a screen reader, at 360 px, in light and dark, and with amounts hidden. Covers native elements, CSS Modules, amounts, dates, how well a number is known, the text catalog and untrusted document text. Use when adding or changing a component, a screen, a style or any text a person reads.
---

# Building components

Why there is no component library: [ADR-0004](../../../docs/decisions/0004-native-elements-and-css-modules.md).

Look into `app/components/` first, and at all of it with `npm run specimen` ([the specimen](../../../docs/architecture.md#the-specimen)). **A new component, and a new state of an old one, goes into `app/routes/specimen.tsx` in the same change**, with its captions in `app/text/specimen.ts`. That is where axe, the keyboard and both colour schemes check it. A component that is a whole `<Page>`, such as `ErrorPage` and `SignInProblem`, has a `<main>` of its own, so it doesn't go there: check it with `checkScreen` at an address that shows it.

## Elements

- One of a few, all in view, is `<Choice>`: with `defaultValue` in a form that is read with `FormData`, and with `value` and `onChange` in a `Form` of `app/forms/`. Where each needs words of its own it is `<RadioField>`. A browser test clicks the words of a `<Choice>`, which lie above its radio button.
- A `<textarea>` is `<TextAreaField>`, which brings all of itself into view after Tab. The browser shows only the line with the cursor, and the rest can stay behind the bar at the bottom of a phone.
- Take the native element: `<button>` for what acts, a link for what leads somewhere, `<select>`, `<input type="date">`, `<dialog>` with `showModal()`, `<details>`. Never a `<div>` with `onClick`, and no ARIA role that an element already has.
- If HTML has no element for it, stop: a widget from a library needs an ADR.
- Tables are `<table>` with `<th scope>` and a caption. `<Table>` takes `rows`, or `groups` of rows with a name and totals of their own. An empty cell is `null`, and has no line on a phone. At 360 px a table becomes a list by CSS, or loses columns that the row's own page shows. Never sideways scrolling.
- A screen is one `<Page>`. It has the `<main>` and the `<h1>`, and takes the focus to the `<h1>` after a navigation. The headings below it are in order.
- A screen beside another one is a `<Panel>`, given to `<Page panel>`. A heading in it is a `<PanelHeading>`, because its level depends on whether the panel stands alone. Look at it with `/specimen?panel`.
- What changes without a navigation, such as a saved message or a new state of an import, is in a live region that was on the page before. So `<Message>` always stands there, and only its children come and go: `<Message tone="note">{saved && …}</Message>`, never `{saved && <Message>…}`. What a button brings up stands below that button, or the second click of a double one hits something else.
- A native `<dialog>` closes on Escape by itself, before React hears of it. `<Dialog>` keeps `open` and the element together, so don't call `showModal()` elsewhere.
- `<Button>` and `<LinkButton>` are flex boxes, which drop the space between a word and a component. Put a sentence with a component in it into one `<span>`.
- On a phone the navigation of `<Frame>` is fixed at the bottom, and `frame.module.css` leaves room for it with `scroll-padding-bottom`. Nothing else may be fixed or sticky there without that.
- Every focusable element shows its focus. `base.css` does it: never `outline: none`. Targets are at least 24 px, and 44 px on a narrow screen.

## Styles

- One CSS Module beside the component. Colours, spacing and type only through the custom properties of `app/styles/tokens.css`, where each colour is defined with `light-dark()`.
- A class that adds to another one takes it over with `composes`. The type of `styles.name` can be `undefined`, so the linter refuses it in a template.
- Narrow is `@media (max-width: 40rem)`, everywhere. A custom property can't stand in a media query. What also stands in a panel asks for its own room with `@container`, and not for the window's. The styles of a route are gone before its cleanup runs, so measure nothing there.
- **Colour never says something alone.** A difference has its sign and a word.
- Numbers use `font-variant-numeric: tabular-nums` and stand on the right. An `<Amount>` of up to 20 characters never wraps in a table, and a longer one may. Just above 40rem three such columns fit beside one column of text, and two beside two. A table with more leaves columns out there.
- No `style` prop: the policy blocks it in the server's HTML, and the page would look right only after hydration.

## Amounts and dates

- A date field reports a change for each part that is typed. Act on a button or on Enter, never on its change.
- Every amount is an `<Amount>`, every date a `<BusinessDate>`, every moment a `<Timestamp>`. Never a bare `{position.quantity}`. Otherwise it isn't formatted, and stays visible while amounts are hidden. Only market prices and rates [stay visible](../../../docs/architecture.md#hidden-amounts) then: they say nothing about the person. Write one with `format` and the minor units of the currency that it is in, the `quote_currency` of a quote, and never turn it round.
- What goes in or out, and a difference, is an `<Amount signed>`: it has a plus sign too. Which way a difference goes is in its sign, `isNegative`. Never take the sign off for a sentence: show the amount as the API gives it.
- The API states no unit. For a currency it is `fiat_code`, and for any other asset its name: `600 Example Co`. Never "shares", which the ledger doesn't say.
- Minor units and the names of currencies and countries come from the API's lists. Never from `Intl` or a table of our own. `minorUnits` is `null` for a currency that has none stated, such as gold, and for what is no currency. Then nothing is padded. It never becomes `0`, which is what the yen has. The loader gives them with each unit.
- Never put an amount into a page title, an `aria-label`, a `title` attribute or a `data-` attribute.
- Where something is held is a `<HoldingPlace>`, and how much a `<HeldUnits>`: units on their way have two accounts and a day, and an unknown quantity has words.
- **Say how well a number is known**, with `<HowKnown>`, wherever a holding is shown: matched by the statement of a day, only calculated, from an older statement, starting balance not known, or not known. It takes the holding's `statement` as the API gives it, the day that is shown and the minor units. A comparison belongs to the statement's own day, so the words name it. An unknown quantity is words, never `0` or a dash.
- A total with `coverage: "partial"` says so beside the number, in the same size of attention, with how many holdings are missing.
- The API counts a holding of nothing as zero without a price. So if a total or a group is partial and nothing else in it has a value, its `0.00` is no figure: say that it isn't known.
- What a rounded list adds up to isn't the total. The total is the API's.
- Restricted, blocked and old amounts are facts: quiet text, no warning colour. Only what needs a decision gets attention.

## Text

- All text comes from `app/text/en.ts`: `text("key", values)`, or `<Text id="key" values={…} />` when a value is a component. Both are in `app/text/text.ts`.
- The linter finds letters in JSX, and in `aria-label`, `title`, `alt` and `placeholder`. It doesn't find a word in another prop, such as `label`, in a variable, or in what `meta` returns. Nor does it find a sentence put together from pieces: write whole sentences with placeholders.
- A count has two entries, `items.one` and `items.other`. The call names `items` and gives `count`, a number. No other key ends in `.one` or `.other`.
- A key has a dot, and stands whole where it is used. A key put together, such as `` `month.${number}` ``, counts as unused in `tests/unit/text.test.ts`: write a table from the code to its key.
- A code of the API goes through `reasonText`, `failureText` or `issueText`, and a value of an enumeration through `wordFor("OperationType", type)`. Each has general words for one that it doesn't know. A new enumeration gets a table in `WORDS` of `app/text/codes.ts`, which a test compares with the contract.
- Write as the vision does: plain, exact, no blame, no exclamation marks. Say what happened, what it means for the person's data, and what they can do.

## Text from a document or a person

- Render it as a child, `{excerpt}`, inside `<DocumentText>`, which keeps line breaks, wraps a long word, has words for an empty text, and is covered while amounts are hidden. The `source` of a balance and of a quote, the notes of a deposit's terms, the reason of a revision and the `evidence` of a restriction are such texts too. The name of a sheet stands in a sentence of ours, so `<Evidence>` leaves it out while amounts are hidden.
- Never make a link, an attribute that is an address, a CSS value or a class name from it.
- It can be written from right to left. Then the browser draws a number that follows it on its other side, though the text is right, and the next name can begin with one. So each name with a number or another name after it in the same sentence stands in a `<bdi>` of its own, as in `<HoldingPlace>`, and a test looks at the order on the screen, as `rates.spec.ts` does.
- It can be long, empty, or one word of 4,000 letters. It must wrap. The `break-word` of `base.css` is enough in a plain block. It makes no box narrower whose width comes from its text: a column of a grid needs `minmax(0, 1fr)`, and a cell of a table, a flex item, an item of a grid with `justify-items: start`, a `<legend>` and a button need `overflow-wrap: anywhere`. `<Table>` gives it to its cells of text and not to a column with `number: true`, so a name in such a column, also in words that stand there instead of a number, needs an element of its own with it. So show `specimen.long_name` in each text of a new component. `checkScreen` looks at 1280 px and 360 px only, so try the widths between.

## Server and browser render the same

- Nothing that differs between the two in the first rendering: no `Date.now()`, no `Math.random()`, no `window`, no local time zone, no locale of the browser. What the browser alone knows, such as `todayHere()` and the state of a history entry, which is there again after a reload, waits for `useHydrated()` of `app/components/hydrated.ts`, as in `<Timestamp>` and `<SavedNote>`. An effect that sets a state for it is refused by the linter.
- **A form that works before hydration has uncontrolled fields** (a `Form` of `app/forms/` doesn't, and has controlled ones: `building-forms`), with `defaultValue`, and is read with `FormData`. React doesn't hear of what was chosen before it had the page, or of what the browser brings back with the page, and a `value` from its state would replace it.
- React's console error about hydration fails the browser tests. Find the cause. `suppressHydrationWarning` isn't one.
