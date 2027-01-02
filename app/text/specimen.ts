// The captions of the specimen. A catalog of its own, because en.ts ships and the specimen never does.

import { reader } from "./text";

export const specimen = {
  "specimen.title": "Every basic component",
  "specimen.hide": "Hide amounts",
  "specimen.show": "Show amounts",
  // One word of 100 letters, as a person or a document may name something.
  "specimen.long_name":
    "Example_Example_Example_Example_Example_Example_Example_Example_Example_Example_Example_Example_Fund",
  "specimen.gold": "Gold",

  "buttons.heading": "Buttons and links",
  "buttons.primary": "Save",
  "buttons.plain": "Save and add another",
  "buttons.disabled": "Record 14 items",
  "buttons.link": "Leave this page",
  "buttons.sentence": "A link in a sentence leads to {link}.",
  "buttons.sentence_link": "the page that fails",

  "fields.heading": "Fields",
  "fields.asset_heading": "Asset name and identifier rows",
  "fields.transfer_heading": "Transfer with a fee",
  "fields.transfer_fee_refusal": "The fee needs an amount.",
  "fields.lots_heading": "Lots to draw from",
  "fields.lots_refusal":
    "The chosen lots come to more than the whole quantity.",
  "fields.name": "Name of the account",
  "fields.name_hint": "As the bank calls it",
  "fields.name_refused": "Name of another account",
  "fields.name_refusal": "You have an account with this name already.",
  "fields.account": "From",
  "fields.account_refused": "To",
  "fields.account_refusal": "Choose an account.",
  "fields.none": "Not chosen",
  "fields.group_georgia": "Georgia",
  "fields.group_wallets": "Own wallets",
  "fields.account_current": "Bank A, Current",
  "fields.account_deposit": "Bank A, Deposit 41",
  "fields.account_wallet": "Wallet 1",
  "fields.date": "Date",
  "fields.date_hint": "The day on the statement",
  "fields.date_refused": "Received on",
  "fields.date_refusal": "This is before {day}, when it was sent.",
  "fields.amount": "Amount in",
  "fields.amount_hint": "Digits and one point, such as 1300.50",
  "fields.amount_refused": "Amount out",
  "fields.amount_typed": "ten",
  "fields.amount_refusal": "The account held {held} GEL on {day}.",
  "fields.rate": "What 1 CAD is worth in USD",
  "fields.rate_long": "What one of something with a long name is worth",
  "fields.rate_before": "1 CAD =",
  "fields.rate_after": "USD",
  "fields.locked": "Amount, while it is being saved",
  "fields.locked_value": "1300.50",
  "fields.locked_choice": "Account, while it is being saved",
  "fields.disabled": "Institution",
  "fields.disabled_value": "Bank A",
  "fields.lines": "Where the balance is from",
  "fields.lines_hint": "It can have several lines",
  "fields.lines_value": "Bank A\nThe statement of October",
  "fields.lines_refused": "Where another balance is from",
  "fields.lines_refusal": "This is needed.",
  "fields.lines_locked": "Text, while it is being saved",
  "fields.switch": "Allow interest on interest",
  "fields.switch_hint": "As the contract states it",
  "fields.switch_refused": "Allow paying in more",
  "fields.switch_refusal": "The terms don't allow that.",
  "fields.switch_locked": "A switch, while it is being saved",
  "fields.switch_disabled": "A switch that can't be used",

  "radios.label": "What it is for",
  "radios.first": "The ledger counts from this day",
  "radios.first_hint": "What comes later adds to it.",
  "radios.second": "Compare with this statement",
  "radios.second_hint": "It changes nothing.",
  "radios.refusal": "Choose one.",
  "radios.locked": "A choice, while it is being saved",

  "shortfall.heading": "Too little of something",

  "choice.label": "Group by",
  "choice.country": "Country",
  "choice.institution": "Institution",
  "choice.kind": "Kind",
  "choice.currency": "Currency",
  "choice.controlled": "Kind of grouping, as a form keeps it",
  "choice.locked": "Grouping, while it is being saved",

  "held.heading": "What was held the day before",

  "messages.heading": "Messages",
  "messages.note": "Bank A holds {amount} CAD, which has no rate yet.",
  "messages.error": "The ledger can't be reached. Nothing was saved.",
  "messages.save": "Save the balance",
  "messages.saved": "The balance was saved.",

  "dialog.open": "Void the operation",
  "dialog.title": "Void this operation?",
  "dialog.meaning":
    "The {amount} GEL of {day} no longer count. The operation stays in the history.",
  "dialog.reason": "Reason",
  "dialog.confirm": "Void it",
  "dialog.cancel": "Keep it",

  "table.caption": "Holdings on {day}",
  "table.grouped": "Holdings in groups",
  "table.holding": "Holding",
  "table.held": "Held",
  "table.value": "Value in USD",
  "table.statement": "Statement",
  "table.fund": "Pension fund P",
  "table.none": "None",
  "table.note": "Note",
  "table.note_difference": "The statement says {amount}",

  "amounts.heading": "Amounts and dates",
  "amounts.minor_units": "With minor units",
  "amounts.unknown_units": "Without minor units",
  "amounts.negative": "Negative",
  "amounts.zero": "Zero",
  "amounts.signed": "What came in, with its sign",
  "amounts.long": "With 38 digits",
  "amounts.day": "A day",
  "amounts.moment": "A moment",

  "known.heading": "How well a number is known",

  "holdings.heading": "Where something is held, and how much",

  "first_day.heading": "The guide of the first day, on the way",

  "operations.heading": "Operations of an account",
  "operations.source": "Statement of September, balance 1250.50",

  "facts.heading": "What a record states",
  "facts.sent": "Sent",
  "facts.unknown": "An amount that can't be read",

  "evidence.heading": "Excerpts and their places",
  "evidence.words": "31.10.2026 Interest 1250.50",
  "evidence.sheet": "October 1250.50",

  "history.heading": "Every version of a record",
  "history.reason": "Entered twice, 1250.50",

  "panel.name": "A panel beside the page",
  "panel.close": "Close the panel",

  "document.heading": "Text of a document",
} as const;

export const { text: caption, Text: Caption } = reader(specimen);
