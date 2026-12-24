---
name: building-forms
description: How to build a form in portled-ui that keeps what was typed, shows each refusal of portled-api beside its field, survives a sign-in and a restart, and never records something twice. Covers field names, drafts, the Idempotency-Key, unknown outcomes and FormAnswer. Use when adding or changing any form or action that changes data, including review decisions and uploads.
---

# Building forms

The reasons and the cases are in [ADR-0008](../../../docs/decisions/0008-forms-keep-their-key-and-their-text.md). The [source layout](../../../docs/architecture.md#source-layout) says where the shared parts named here live. Use them, don't write a second kind.

## Fields

- **A field's `name` is the path of the API's field**: `quantity`, `debit.amount`, `fees.0.booked_on`. The refusal's `fields[].path` then finds it, and `toBody` builds the request from the names.
- What only the form needs starts with `_`, such as `_key` and `_person`. `toBody` leaves it out.
- An empty optional field is left out of the request. The API refuses `""`. In an upload nobody can take it out later, so the browser doesn't send it.
- An amount is `<AmountField>`: `type="text"` with `inputMode="decimal"`, never `type="number"`, which rounds, takes `1e5` and changes with the mouse wheel. A date is `<DateField>`, without a maximum.
- Check in the browser only what spares a round trip: required, a form of amount that can't be read. The API's rules stay with the API. Don't copy one, such as "received before sent".

## Refusals

- Return `refused(error, fieldNames)`, with the API's status. It puts each reason beside its field, and what has no field on the screen at the top. **Nothing may be dropped.** Test a path that the form doesn't have.
- Beside the field means: the text is in the field's `aria-describedby`, the field has `aria-invalid`, which the fields of `app/components/` do with what they get as `refusal`, and the focus moves to the first refused field, or to the summary.
- Say the details in words and with components: the shortfall as `<Amount>`, the day as `<BusinessDate>`.
- `409 stale_revision` shows the newer state and keeps the text. Never repeat with the newer revision without asking.

## The key

For operations, corrections, uploads and commits:

- **One key for each opened form, until a success.** An upload has one for each chosen file, and a commit one for each opened review. Never a new one because the content changed or was refused. The API forgets the key of a refused change. A new key after a lost answer can record twice.
- It is made in the browser with the draft, never in a loader.
- `idempotency_key_reused` means that an earlier version was saved, and names no record. The action sends the other marked versions again with the same key until the API repeats its answer. Then show what was saved beside what was typed. Never answer it with a new key.

**Mark first, then send, in every form.** The version goes into the draft with a mark before the request leaves. Only a definite answer about that version clears the mark: refused, or nothing was sent. `saved` ends the draft. A redirect to sign in is no answer about it, so the mark stays. An answer that never came can't write anything, so a mark set afterwards misses every reload and every restart.

A form that opens with a mark settles it before Save is there:
- with a key: send the **newest** marked version again, and say that the save is being finished. The oldest could record content that the person has corrected since. Two can't do that: an upload, whose file is gone, leads to the list of statements, and a commit reads the import and shows its state.
- without a key: show the text and the current state. Send nothing by itself.

**After a success** the action returns `saved` with the address to go to, never a redirect. `Form` removes the draft with its marks, then navigates and replaces the history entry.

**One submission at a time, in every form.** The shared `Form` ignores a second submission from the first event on. Use it for everything that changes something at portled-api, and never a bare `<form>`. Signing out and hiding amounts have no draft and are plain. A state that disables the button comes a rendering too late for a double click.

Without a key, for accounts, institutions, assets, balances, rates, settings and review decisions: after `OutcomeUnknown` the action reads the current state and returns it, and the form shows it before it offers to save again. A review decision needs no mark: its page shows the state each time.

## Drafts

- `useDraft` keeps the values and the key in `sessionStorage` under the person and the address. Clear it after a success and on Discard. Pressing the button to sign out clears all of them, in every tab through the `BroadcastChannel`, and nothing is written after that. A draft from before the last signing out is removed, not restored: a reopened tab can bring one back. Never keep a draft in `localStorage`.
- Restoring says so: "This is what you typed before you were signed out."
- Every form carries `_person`, and the action refuses another one.

## Tests for each form

1. It saves, and the request has the right body. An amount arrives as typed, digit for digit.
2. One refusal for a field, and one without a field.
3. The API is unreachable, and the outcome is unknown.
4. The session is gone when it is sent. After signing in, a form with a key finishes the save by itself, says so, and there is one record. A form without a key shows the text and the current state, and nothing was sent.
5. A double click: the stand-in got one request. After the save, a reload and the back button send nothing.
6. A reload while the save is under way, and a restart of the server then. With a key the newest version is sent again. Without one nothing is sent before the state was read.
7. With a key: the answer lost, then the content changed. The API got the same key, then the earlier version, and the screen shows both.
