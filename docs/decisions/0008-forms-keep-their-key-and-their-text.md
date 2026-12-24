# ADR-0008: A form keeps its key and its text until it is saved

- **Status:** Accepted, 2026-12-24
- **Impact:** critical
- **Decided by:** user

## Context

portled-api takes an `Idempotency-Key` for operations, corrections, uploads and commits. A form must never record something twice, whatever happens to the connection, and must never lose what a person typed. System [ADR-0002](https://github.com/sokol88-dap/portled-platform/blob/main/docs/system/decisions/0002-portled-ui-is-a-backend-for-frontend.md) ends every session with a restart, so a form can be open while its session is gone.

What portled-api does with a key ([idempotency](https://github.com/sokol88-dap/portled-api/blob/main/docs/accounting.md#idempotency)):
- The key is stored in the transaction of the change. **A refused change rolls back, and its key with it.** So after a `404`, `409` or `422` the same key is free again, also for other content.
- The same key and content after a success returns the first answer.
- The same key with other content after a success gets `409 idempotency_key_reused`. That answer names no record.

So a new key for corrected content is never needed. It can do harm:

1. The person saves 1,300.00. It is recorded, and the answer is lost.
2. They change it to 1,350.00 and save.
3. With a new key, both are recorded. With the same key the API answers `409 idempotency_key_reused`, and nothing is recorded twice.

A new key after a refusal has the same hole, if an earlier attempt of that form had an unknown outcome: a refusal for a field comes before the key is looked at, and says nothing about the earlier attempt.

**Where typed text is kept is the user's decision**, because the text holds amounts, and the browser may write it to its profile on the disk. The choice was between keeping it in the browser tab until it is saved, discarded or the person signs out, and keeping it only while the page is open. The user chose the tab: a half-filled form then survives a reload, a new sign-in and a restart, and keeps its protection against recording twice. This release runs only on the person's own PC, where the browser shows the same amounts anyway. How the key works follows from portled-api and is the architect's part.

## Decision

**One key for each opened form.** It is made when the form opens, and is replaced only after a success, for "Save and add another". A refusal, an error, a change of the content and an unknown outcome all keep it.

| Answer | What the form does |
|---|---|
| Success, also a replayed one | The action answers `saved` with the address to go to. The form removes the draft, marks included, and then goes there. |
| `409 idempotency_key_reused` | An earlier version of this form was saved. The action sends the marked versions once more with the same key. For the one that was saved the API repeats the stored answer, which names the record, and records nothing. The person sees what was saved beside what they typed, and can correct the one to the other. |
| Any other refusal, or nothing was sent | Keeps everything, and clears the mark of this version. The reason stands beside its field. |
| Unknown outcome | Keeps everything, the mark too. Says that sending it again is safe. |
| No answer at all, because the page was reloaded or this server restarted | The mark is still in the draft. The form settles it when it opens again. |
| A redirect to sign in, because the session is gone | The same. A redirect is no answer about the version. After the sign-in a form with a key finishes the save by itself and says so. One without a key shows the text and the current state. |

- The key is made in the browser, with `crypto.randomUUID()`, as part of the draft. A loader must not make it: it runs again after each change, and would hand out a new one. So the button that sends the form is enabled only once the page is hydrated, and the action refuses a form that should have a key and has none.
- An upload has a key for each chosen file, and a commit one for each opened review. A commit that finds its key reused, or the import committed, reads the import and shows it as it is.

**A version is marked as sent before the request leaves.** If the draft learned of it only from an answer, a reload or a restart in the middle of a save would leave a draft that looks as if it had never been sent. So the form first writes the version it is about to send into the draft, with a mark, and then sends it. **Only a definite answer about that version clears its mark**: it was refused, or nothing was sent to portled-api. A success ends the draft.

There can be several marked versions, because two answers in a row may be lost. They go along with each later attempt.

**A form that opens with a mark has an unknown outcome, and settles it before anything else can be done.** It says that it is finding out whether the last attempt was saved.
- **With a key** it sends the *newest* marked version again. If nothing had been saved, this saves what the person last asked for. If that version had been saved, the API repeats its answer. If an older one had been, the API answers `idempotency_key_reused`. Sending the oldest first would be wrong: if nothing had been saved, it would record content that the person has since corrected.
- **After `idempotency_key_reused`** the other marked versions are sent, until the API repeats an answer. The key is taken for certain then, so none of them can be recorded anew.
- **Without a key** it reads the current state and shows it. Save is offered only after that.
- **An upload** can't be sent again, because the file is gone after a reload. It leads to the list of statements, newest first, before a file can be chosen.

**Drafts in `sessionStorage`.** The typed values and the key are written on each change, under the person's ID and the form's address, and read back when the form opens. They are removed after a success, by "Discard", and for all forms in all tabs of the browser when the button to sign out is pressed.

**The person is checked.** A form sends the ID of the person it was rendered for, and the action refuses it with `409` if someone else is signed in now.

## Consequences

- A form survives a reload, a sign-in and a restart, also in the middle of a save, and what takes a key is still never recorded twice.
- Without a key a person decides, with the current state before them, whether to save again.
- What was typed lies in the browser's tab until it is saved, and the browser may write it to its own profile. It holds amounts and account IDs of the person at that browser, and never a token. System ADR-0002 keeps tokens out of the browser, and not what the person sees and types there.
- A file can't be kept. After a sign-in it has to be chosen again.
- The rules depend on portled-api forgetting refused keys and repeating stored answers. An end-to-end test checks both.
- A version is sent again as the same values through the same code. If the interface was upgraded in between and builds the request differently, the API doesn't recognise it. The form then says that an earlier version was saved, and leads to the account's newest operations.

## Alternatives considered

- **A new key whenever the content changed.** Simple to explain, and records twice in the case above.
- **A key from the content.** Two equal purchases on one day would become one.
- **Text kept only while the page is open.** Nothing would stay behind in the browser. A reload, an expired session or a restart would lose what was typed, and after a lost connection a reload would lose the key as well, so the same operation could be recorded twice.
- **Drafts on the server.** They would be lost in the restart they are there for, or need a store.
- **Signing in within a second tab, with the form left open.** Nothing would be stored. It fails for a reload, and for a person on a phone it is a puzzle.
