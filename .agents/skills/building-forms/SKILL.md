---
name: building-forms
description: How to build a form, or a page with a request for each row, in portled-ui that keeps what was typed, shows each refusal of portled-api beside its field, survives a sign-in and a restart, and never records something twice. Covers field names, drafts, the Idempotency-Key, unknown outcomes and FormAnswer. Use when adding or changing any form or action that changes data, including review decisions and uploads.
---

# Building forms

The reasons and the cases are in [ADR-0008](../../../docs/decisions/0008-forms-keep-their-key-and-their-text.md). The [source layout](../../../docs/architecture.md#source-layout) says where the shared parts named here live. Use them, don't write a second kind.

## The parts

Look at `app/routes/rates.new.tsx`, the first form, before you write another one.

| Part | Does |
|---|---|
| `Form` in `app/forms/form.tsx` | Everything that is the same for each form: the draft, the marks, one submission at a time, the look-up, the summary, the focus. A route gives it the fields, `required`, `amounts`, `labels`, `back`, and one of two: `showCurrent` without a key, which puts what the ledger holds now into words, or `keyed` with a key, which puts a version into words. |
| `readSubmission`, `toBody` | The action's side: who sent what, and the request made of the names |
| `sendChange`, `readNow`, `lookedUp`, `wayBack` in `app/routes/send.server.ts` | What an action does with all that: the answer for each way in which a change can end, the reading of what may have been saved, the answer to a look-up, and where the form leads. Don't write the `catch` again. |
| `refused`, `otherPerson`, `unreachable`, `unknown` in `app/forms/answer.ts` | The answers with their status. `saved` is returned as it is. `refused` takes what the reason says more, `RefusalDetails`, which `sendChange` asks its `details` for. |
| `Rows` in `app/forms/rows.tsx` | A [page with several requests](#a-page-with-several-requests) |

- **A save leads to another address than the form's own.** At the same one `Form` stays as it is, done for good and without its fields. `wayBack` sees to it.
- **One `Form` for each address**, because the draft belongs to the person and the address. Two of them on one page overwrite each other's text and marks. A [page with several requests](#a-page-with-several-requests) uses `Rows`.
- The fields are controlled: spread `field(name)` into `<TextField>`, `<AmountField>`, `<DateField>` or `<SelectField>`. Change several at once with one `change(next)`, and never with two. It does nothing while the form is locked, during a save and until every mark is settled, so don't keep a value in a state of your own.
- The first rendering has `initial` in disabled fields. So `initial` holds nothing that only the browser knows.
- **What the change is about comes from the address, and never from the values.** They come from the browser's storage and can name another record. Take from them only the names that the form has, as `balanceRequest` of `app/forms/balance-values.ts` does.
- **An address that takes no change any more** gives `Form` a `closed` with the way on, as `app/routes/balance.correct.tsx` does for a balance that was replaced. Never redirect from it: a mark of the form would be left behind, and the version it stands for may be what replaced it.
- **A form that would show recorded amounts in its fields** isn't rendered while amounts are hidden. It asks to show them.

## A form that changes something

Look at `app/routes/institution.tsx` before you write another one.

- **It sends only what was changed.** `initial` is `withWas(shown)`, and the action takes the fields from `changedIn(values, marked, names)`. Never compare with the current state of the ledger instead: that would undo what another tab has changed.
- **Give `Form` a `fieldsNow`**: what the look-up has found, by the names of the fields. With it a field that neither the person nor a marked version has changed shows the present value after a lost answer, also before a reload.
- If nothing differs, send nothing and answer `saved`.
- **A value that the ledger has can't be emptied**, also one that was recorded without an answer. An empty value is never sent, so the form would say "Saved" and change nothing. Give `required` as a function of what `fieldsNow` has returned, as `app/routes/account.edit.tsx` does.
- **Test what an untouched field shows**, once with a restored draft and once after a lost answer: change the ledger, look at the field, choose the old value again, and see it sent.
- **The sentence of a version names only what it sent**, `changedIn(version.values, marked.slice(0, index), names)`. The other fields may be old, and "The ledger has it" below them would claim them too. `isThere` is `null` for one that sent nothing.
- `saved` has `on: null` if what was changed is of no day.
- A yes or a no is a `<CheckboxField>` with `checked`, and `change` with `"true"` or `"false"`. `field(name)` gives it its `refusal` and `readOnly`.

## A form that replaces a record

A correction of a balance is a whole new record, so it sends every field and not what was changed. Fill every field of the request from the record, also one that is folded away, or it is lost without a word. A look-up takes what the record replaced into account: the same values that replaced nothing are another record. It compares every field that was sent, `null` being a value of its own, because another replacement of the same record may have the same totals. The history and the comparison after a lost answer show every field that the record states, the reason too, or two records look alike. The comparison shows them for each version that was sent as well, because two lost answers can be about the same totals. A word about what a choice does, such as "it changes nothing", holds for what is replaced too.

## A page with several requests

Look at `app/routes/rates.update.tsx` before you write another one, and read [what `Rows` does](../../../docs/architecture.md#a-page-with-several-requests). It knows nothing of what a row is about. The route gives it the rows, each with its `key`, `about`, `fields` and `required`, and:

- **`rowOf`**, which makes the row of a version again. It has to work for a row that the loader no longer lists, and return `null` for values that name nothing, because storage can hold anything. One thing has one `key`: an asset's price is one row, with or without a currency.
- **`amounts`**, without which a row counts as empty and isn't sent.
- **`about`**, the request's names for what the row is about. **The action checks them** against what the person has before it sends anything, and throws `notFound(id)` for anything else. Here alone the values say what a change is about.
- **`adding`**, if a person can add rows. It gets `add`, the rows that are shown, the draft values, whether a save blocks adding and a callback to change the draft. Then `rowOf` also makes the rows that only the draft knows of. `children` gets what the ledger last refused for its row, for what a reason offers, such as `OpeningThere`.
- A field of a row may have a common name, such as `source`: filled in, it replaces the common one for that row. Only the names in its `fields` are taken from what is stored for a row, so that a draft can't replace what stands in a common field.

The action is that of a form: `readSubmission`, the same answers, and for a look-up (`values: null`) it only reads.

## Fields

- **A field's `name` is the path of the API's field**: `quantity`, `debit.amount`, `fees.0.booked_on`. The refusal's `fields[].path` then finds it, and `toBody` builds the request from the names.
- What only the form needs starts with `_`, such as `_turned`. `toBody` leaves it out. `_id`, `_person`, `_marked` and `_look` are `Form`'s own, and only `app/forms/submission.ts` knows them.
- An empty optional field is left out of the request. The API refuses `""`. In an upload nobody can take it out later, so the browser doesn't send it.
- **An amount that can be below zero**, such as a balance, needs `signedAmounts` on `Form` or `Rows` and the third argument of `toBody`. Without them a minus sign is refused.
- `toBody<QuoteRequest>(values, ["price"])` takes the paths of the amounts, with a `*` for a place in a list. The compiler knows them from the request. A row of a list is never dropped, also an empty one, or the paths of a refusal would name another row.
- `toBody` gives strings. A boolean of the request is made in the route or beside the fields, as in `app/forms/account-values.ts`.
- **Text that is filled with what the ledger has**, and can have several lines there, is `<TextAreaField>`. An `<input>` drops the line breaks, and a save after an edit loses them.
- A list that the person fills, such as the currencies of an account, has a field for each row, named by its place, and buttons to add and to remove one (`app/forms/account-fields.tsx`). `required` takes `currencies.*`, so that an empty row is said to be missing and isn't sent. The button that removes a row ignores a `detail` above 1, because the next row moves up under the pointer.
- **A removable row keeps its own identity in the draft.** Use `fieldOrigin` on `Form` to find the old path of a field in the version the API refused. Send the rows in their current order, without the identity. Test that removing a middle row moves the next refusal with its field.
- A list the API replaces as a whole, such as asset identifiers, is one tracked value on edit. Use `fieldView.project` to derive indexed control paths after restoring the draft or reading what the ledger has. Set `fieldView.same` when comparing a tracked value needs the same rules as the request. Compare submitted values and keep row identities for field paths. Use `sameVersion` when comparing requests for explicit retry confirmation also needs to ignore draft-only values.
- Use an exact indexed path in `required` when what is needed depends on the row, such as a fee named by asset or currency. Test that leaving a row blank sends nothing.
- **What isn't on the screen isn't sent.** A field that shows for one choice alone, such as the country of a wallet, is left out of the request and of `fieldNames` for any other. And what isn't sent isn't shown as chosen: the field goes with the choice that it depends on.
- An amount is `<AmountField>`: `type="text"` with `inputMode="decimal"`, never `type="number"`, which rounds, takes `1e5` and changes with the mouse wheel. A date is `<DateField>`, without a maximum.
- Check in the browser only what spares a round trip: required, a form of amount that can't be read. The API's rules stay with the API. Don't copy one, such as "received before sent".

## Refusals

- Return `refused(error, fieldNames)`, with the API's status. It puts each reason beside its field, and what has no field on the screen at the top. **Nothing may be dropped.** Test a path that the form doesn't have.
- If an action cannot turn a field's value into a request, return a field refusal with the attempt's ID. This clears the mark so the person can edit the draft or discard it.
- Beside the field means: the text is in the field's `aria-describedby`, the field has `aria-invalid`, which the fields of `app/components/` do with what they get as `refusal`, and the focus moves to the first refused field, or to the summary.
- **A `403` and a `404` are pages**, also for an action: `throw pageFailure(error, id)`, with the ID of the version, so that the error page clears its mark.
- Say the details in words and with components: the shortfall as `<Shortfall>`, the day as `<BusinessDate>`. The shared `Refusal` shows them, so a new kind of detail goes there and in `RefusalDetails`. The action returns what the screen shows, never the IDs that the API states and no screen needs.
- Say a shortfall at the top when the API gives no field path and the form offers more than one possible amount.
- `409 stale_revision` shows the newer state and keeps the text. Never repeat with the newer revision without asking.

## The key

Look at `app/routes/operation.new.tsx` with `app/routes/send-operation.server.ts` before you write another form with a key, and read [what `Form` does](../../../docs/architecture.md#a-form-with-a-key). `keyed` makes the key, finishes a marked save and shows what was saved before. An action answers `savedBefore` of `app/forms/answer.ts`.

For operations, corrections, uploads and commits:

- **One key for each opened form, until a success.** An upload has one for each chosen file, and a commit one for each opened review. Never a new one because the content changed or was refused. The API forgets the key of a refused change. A new key after a lost answer can record twice.
- It is made in the browser with the draft, never in a loader.
- **One route, draft and key for what a person can turn into each other**, such as the kinds of an operation. A kind is a value of the form: a file in `app/forms/operations/` and its line in `kinds.ts`.
- **A submission has an ID for each attempt, and the version that it sends another**: `id` and `version` of `Submission`. A mark goes by the version, and an answer by the ID. Pass both to `sendChange`.
- **A note of a save that stays above the next entry says which one it means**, such as "The entry before this one was saved" after "Save and add another". A bare "Saved" would stand over a refusal or an unknown outcome.
- **While a mark of another version is left, say that its outcome isn't known**, beside whatever the last attempt was told, and never that nothing was saved.
- **What was saved earlier and [says the same](../../../docs/architecture.md#what-says-the-same) as the fields is a save**, and not a saved version beside another text.
- Give a keyed form `sameVersion` if its draft keeps fields that its request leaves out. Compare the submitted fields with `areSame` and keep the order and number of submitted rows.
- **An attempt that sends a marked version again says nothing about the attempt before** unless the ledger got as far as the key. So its mark stays after a `403`, a ledger that can't be reached and `identity_provider_unavailable`.
- `idempotency_key_reused` means that an earlier version was saved, and names no record. The action sends the other marked versions again with the same key until the API repeats its answer. Then show what was saved beside what was typed. Never answer it with a new key.

**Mark first, then send, in every form.** The version goes into the draft with a mark before the request leaves. Only a definite answer about that version clears the mark: refused, or nothing was sent. `saved` ends the draft. A redirect to sign in is no answer about it, so the mark stays. An answer that never came can't write anything, so a mark set afterwards misses every reload and every restart.

A form that opens with a mark settles it before Save is there:
- with a key: send the **newest** marked version again, and say that the save is being finished. The oldest could record content that the person has corrected since. Two can't do that: an upload, whose file is gone, leads to the list of statements, and a commit reads the import and shows its state.
- without a key: show the text and the current state. Send nothing by itself, and not at Enter in a field either once the ledger has what the fields say: saving again has a button of its own that is no submit button. `Form` asks the same action with `values: null`, and the action only reads then. An amount [says the same](../../../docs/architecture.md#what-says-the-same) by its value and not by how it is written, so give `Form` or `Rows` every amount in `amounts`, and compare with `areSame`, never with `===`.

**The look-up answers for each marked version by itself**, from that version's own values. Two lost answers can be about different days.

**A record is the one that was sent only if it is also in the state of a new one**, though the request names no such state: a closed account isn't the one that was just opened. Show that state with what the ledger has.

**After a success** the action returns `saved` with the address to go to, never a redirect. `Form` removes the draft with its marks, then navigates and replaces the history entry.

**One submission at a time, in every form.** The shared `Form` ignores a second submission from the first event on. Use it for everything that changes something at portled-api, and never a bare `<form>`. Signing out and hiding amounts have no draft and are plain. A state that disables the button comes a rendering too late for a double click.

Without a key, for accounts, institutions, assets, balances, rates, settings and review decisions: after `OutcomeUnknown` the action reads the current state and returns it, and the form shows it before it offers to save again. A review decision needs no mark: its page shows the state each time.

An identifier-free asset registration can match an existing asset after a lost answer. Keep the outcome uncertain and give `Form` a `needsConfirmation` check so the matching draft requires an explicit retry.

## Drafts

- `useDraft` keeps the values and the key in `sessionStorage` under the person and the address. `Form` clears it after a success and on Discard. Pressing the button to sign out clears all of them, in every tab through the `BroadcastChannel`, and nothing is written after that. A draft from before the last signing out is removed, not restored: a reopened tab can bring one back. Never keep a draft in `localStorage`.
- **Storage can fail**, because it is full or blocked, and every access can throw. Then the text stays on the screen and the form says that it isn't kept. Without a stored mark nothing is sent. A form that opens asset registration first checks that it kept the draft so the entry stays open if storage fails.
- Restoring says so: "This is what you typed before." It doesn't say whether it was saved: with a mark nobody knows that yet.
- Every form carries `_person`, and the action refuses another one.

## Tests for each form

1. It saves, and the request has the right body. An amount arrives as typed, digit for digit.
2. One refusal for a field, and one without a field.
3. The API is unreachable, and the outcome is unknown.
4. A `403` and a `404`: the page, and the draft with its text and without its mark.
5. The session is gone when it is sent. After signing in, a form with a key finishes the save by itself, says so, and there is one record. A form without a key shows the text and the current state, and nothing was sent.
6. A double click: the stand-in got one request. After the save, a reload and the back button send nothing.
7. A reload while the save is under way, and a restart of the server then. With a key the newest version is sent again. Without one nothing is sent before the state was read.
   Without a key and with an amount: after the lost answer, write each amount another way, press Enter, and count that nothing more was sent.
8. With a key: the answer lost, then the content changed. The API got the same key, then the earlier version, and the screen shows both.
   A lost answer of a change that was recorded is `cutBody` of the stand-in, and `keeps` of `tests/support/operations.ts` keeps keys as the API does.
