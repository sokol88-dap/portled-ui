/**
 * All text that a person reads or hears. text.ts shows it, and says how a sentence takes a value or a count.
 * A key has a dot, and stands whole where it is used, so that a test can find a key without use.
 */
export const en = {
  "app.name": "Portled",
  "page.title": "{page} · Portled",

  "amount.hidden": "amount hidden",
  "document.hidden": "Text hidden, because it can hold amounts",
  "document.empty": "No text",

  "date.day": "{day} {month} {year}",
  "moment.local": "{day}, {time}",
  "moment.utc": "{day}, {time} UTC",
  "month.january": "Jan",
  "month.february": "Feb",
  "month.march": "Mar",
  "month.april": "Apr",
  "month.may": "May",
  "month.june": "Jun",
  "month.july": "Jul",
  "month.august": "Aug",
  "month.september": "Sep",
  "month.october": "Oct",
  "month.november": "Nov",
  "month.december": "Dec",

  "error.general": "Something went wrong",
  "error.general_help":
    "This page can't be shown. Load it again, or go to the start page.",
  "error.time":
    "It happened on {moment}. The time helps to find the cause in the log.",
  "error.not_found": "Not found",
  "error.start": "Go to the start page",
  "action.try_again": "Try again",

  "sign_in.again": "Sign in again",
  "sign_in.unavailable": "Signing in isn't possible now",
  "sign_in.unavailable_help":
    "Keycloak, which signs people in, doesn't answer as it should. Try again in a minute.",
  "sign_in.refused": "This sign-in can't be finished",
  "sign_in.refused_help":
    "It took too long, was used already, was begun in another browser, or Keycloak didn't allow it. Start again.",
  "sign_in.not_accepted": "The ledger doesn't accept this sign-in",
  "sign_in.not_accepted_help":
    "Keycloak let you in, and the ledger didn't. Portled isn't set up right. Tell the person who runs it.",

  "sign_out.button": "Sign out",
  "signed_out.title": "You are signed out",
  "signed_out.help":
    "What you typed and didn't save is gone from this browser.",
  "signed_out.incomplete": "You are signed out here. Keycloak couldn't be told",
  "signed_out.incomplete_help":
    "What you typed and didn't save is gone from this browser. Until Keycloak's own session ends, this browser may get in again without a password. Try again to end that one too.",

  "frame.screens": "Screens",
  "frame.rates": "Rates",
  "frame.person": "Signed in as {name}",
  "view.date": "Date",
  "view.currency": "Currency",
  "view.no_currency": "None",
  "view.own_currencies": "Yours",
  "view.other_currencies": "All others",
  "view.apply": "Apply",
  "view.already":
    "Where you are it is already {local}. This shows {today}, today in UTC.",
  "view.still":
    "Where you are it is still {local}. This shows {today}, today in UTC.",
  "view.show_day": "Show {day}",
  "amounts.hide": "Hide amounts",
  "amounts.show": "Show amounts",

  "assets.title": "Assets",
  "assets.caption": "What you hold on {day}",
  "assets.place": "Where",
  "assets.quantity": "Held",
  "assets.value": "Value in {currency}",
  "assets.notes": "Notes",
  "assets.no_day":
    "The address names a day that the calendar doesn't have, so no amounts are shown. Choose a date.",
  "assets.empty": "Nothing is recorded yet.",
  "assets.empty_day": "The ledger knows of nothing that you held on {day}.",
  "assets.worth": "What you hold is worth",
  "assets.total": "{amount} {currency}",
  "assets.total_partial": "{amount} {currency}, partial",
  "assets.total_unknown": "Not known",
  "assets.available": "{amount} {currency} available",
  "assets.available_partial": "{amount} {currency} available, partial",
  "assets.all_available": "All of it is available",
  "assets.without_value.one": "1 holding without a value",
  "assets.without_value.other": "{count} holdings without a value",
  "assets.group_partial.one": "Partial: 1 holding without a value",
  "assets.group_partial.other": "Partial: {count} holdings without a value",
  "assets.unanchored": "Some starting balances aren't known",
  "assets.oldest_quote.one":
    "The oldest rate or price in use is of {day}, 1 day old",
  "assets.oldest_quote.other":
    "The oldest rate or price in use is of {day}, {count} days old",
  "assets.group_by": "Group by",
  "assets.by_country": "Country",
  "assets.by_institution": "Institution",
  "assets.by_kind": "Kind",
  "assets.by_currency": "Currency",
  "assets.not_valued": "Not valued",
  "assets.no_total": "No total",
  "assets.show_empty": "Show empty ones",
  "assets.hide_empty": "Hide empty ones",
  "assets.only_empty": "Nothing is left in any of your accounts on {day}.",
  "assets.rounded":
    "Each value is rounded by itself, and so is each total. So they may not add up to the last digit.",
  "assets.missing": "What keeps the total partial",

  "first_day.title": "Your first day",
  "first_day.until": "Shown until your first account has a balance",
  "first_day.currency": "Which currency do you think in?",
  "first_day.currency_help": "Totals are shown in it",
  "first_day.change_currency": "Change the display currency",
  "first_day.institution": "Add a bank, broker or wallet",
  "first_day.institution_help":
    "A wallet of your own needs nothing here: it is an account, which the next step adds.",
  "first_day.added": "Added:",
  "first_day.add_institution": "Add a bank or broker",
  "first_day.account":
    "Add an account and what it held on a day you're sure of",
  "first_day.account_help":
    "The ledger counts from that day on. You can go further back later.",
  "first_day.add_account": "Add an account",
  "first_day.no_balance": "No account has a balance yet.",
  "first_day.choose_opening":
    "If the form asks what the balance is for, choose “{purpose}”.",
  "first_day.add_balance": "Add what {account} held",
  "first_day.since": "Add what happened since",
  "first_day.since_help": "By hand, or from a statement",
  "first_day.since_by_hand": "Add what happened since, by hand",

  "group.on_the_way": "On the way",
  "group.no_country": "No country",
  "group.no_institution": "No institution",
  "group.no_price": "No price",
  "group.no_name": "Name not known",
  "kind.bank": "Bank accounts",
  "kind.term_deposit": "Term deposits",
  "kind.wallet": "Wallets",
  "kind.exchange": "Accounts at exchanges",
  "kind.brokerage": "Brokerage accounts",
  "kind.pension": "Pensions",
  "kind.unknown": "Other accounts",
  "currency.named": "{code}, {name}",

  "holding.account": "{institution}, {account}",
  "holding.account_unnamed": "An account whose name isn't known",
  "holding.institution_unnamed": "An institution whose name isn't known",
  "holding.asset_unnamed": "of an asset whose name isn't known",
  "holding.transit": "From {from} to {to}, sent on {day}",
  "holding.unknown": "Not known how much {unit}",
  "holding.blocked": "{amount} blocked",
  "holding.restricted": "{amount} restricted by the terms of the account",
  "holding.pension": "{amount} restricted as pension savings",
  "holding.in_transit": "{amount} on its way",
  "holding.locked": "{amount} locked until {day}",

  "unvalued.quantity": "It isn't known how much this is.",
  "unvalued.price": "There is no price on or before {day}.",
  "unvalued.rate":
    "There is no rate from {from} into {into} on or before {day}.",
  "unvalued.price_rate":
    "There is no rate from the currency of its price into {into} on or before {day}.",
  "unvalued.unclear":
    "The ledger gives no value, for a reason that Portled doesn't know yet.",

  "rates.title": "Rates and prices",
  "rates.missing": "Missing for {day}, in {into}",
  "rates.none_missing":
    "Nothing is missing. Each holding has a value in {into}.",
  "rates.none_missing_known":
    "Nothing that is held in a known quantity lacks a rate or a price.",
  "rates.holds_back": "What it holds back",
  "rates.unclear": "For another reason",
  "rates.unknown": "How much isn't known",
  "rates.unknown_help":
    "The ledger has no balance to count from by this day, so no rate and no price helps here. A statement does.",
  "rates.in_use": "In use on {day}",
  "rates.none_in_use": "No rate or price is in use.",
  "rates.quote": "1 {asset} = {price} {currency}",
  "rates.of": "Of {day}",
  "rates.old.one": "Of {day}, 1 day old",
  "rates.old.other": "Of {day}, {count} days old",

  "rate.title": "Enter a rate",
  "rate.title_price": "Enter a price",
  "rate.title_any": "Enter a rate or a price",
  "rate.add_rate": "Add this rate",
  "rate.add_price": "Add this price",
  "rate.worth": "What 1 {asset} is worth in {currency}",
  "rate.worth_price": "What 1 {asset} is worth",
  "rate.worth_label": "The number",
  "rate.gap": "1 {asset} =",
  "rate.turn": "Turn round",
  "rate.turned":
    "Type the number anew. Turning it round would be a calculation, and what counts is what your source states.",
  "rate.currency": "Currency",
  "rate.other_currency": "The other currency",
  "rate.asset": "What is priced",
  "rate.choose_currency": "Choose a currency",
  "rate.day": "Day",
  "rate.source": "Source",
  "rate.source_hint": "Where you found it, such as the website of a bank",
  "rate.to_save":
    "This will be saved: 1 {asset} = {price} {currency}, on {day}",
  "rate.sentence": "1 {asset} = {price} {currency}, on {day}",
  "rate.unreadable": "An entry that Portled can't read any more",
  "rate.of_day": "What the ledger has of that day:",
  "rate.none_of_day": "The ledger has nothing of that day.",

  "known.statement": "From the statement of {day}",
  "known.older_statement": "From an older statement, of {day}",
  "known.calculated": "Only calculated",
  "known.ledger_calculated": "Calculated by the ledger",
  "known.unanchored": "Calculated, and the starting balance isn't known",
  "known.not_yet": "Not known: there is no balance to start from by this day",
  "known.matches": "Matches the statement of {day}",
  "known.matched": "Matched the statement of {day}, and only calculated since",
  "known.differs": "The statement of {day} says {stated}",
  "known.differed":
    "The statement of {day} said {stated}, and the ledger {calculated} on that day",
  "known.before_start":
    "The statement of {day} says {stated}, from before the starting balance",
  "known.unclear": "It isn't clear how well this is known",

  "asset.unnamed": "An asset whose name isn't known",

  "accounts.title": "Accounts",
  "accounts.caption": "Your accounts, open and closed",
  "accounts.account": "Account",
  "accounts.institution": "Institution",
  "accounts.kind": "Kind",
  "accounts.status": "Status",
  "accounts.open": "Open",
  "accounts.closed": "Closed",
  "accounts.closing": "Closed from {day} on",
  "accounts.status_unknown": "It isn't clear whether it is open",
  "accounts.empty": "No account is recorded yet.",
  "accounts.add": "Add an account",

  "account.title": "Account",
  "account.edit": "Change this account",
  "account.close": "Close this account",
  "account.correct_closing": "Correct the closing day",
  "account.institution": "{institution}, {country}",
  "account.bank": "Bank account",
  "account.term_deposit": "Term deposit",
  "account.wallet": "Wallet",
  "account.exchange": "Account at an exchange",
  "account.brokerage": "Brokerage account",
  "account.pension": "Pension account",
  "account.kind_unknown": "An account of another kind",
  "account.open": "Open on {day}",
  "account.open_until": "Open on {day}, and closed from {closed} on",
  "account.closed": "Closed on {day}",
  "account.closed_since": "Closed since {closed}",
  "account.not_yet_open": "Not open yet on {day}, only from {opened} on",
  "account.status_unknown":
    "It isn't clear whether this account was open on {day}",
  "account.holdings": "What it holds on {day}",
  "account.asset": "Asset",
  "account.ledger": "Ledger",
  "account.statement": "Statement",
  "account.difference": "Difference",
  "account.held": "Held",
  "account.source": "Where it is from",
  "account.not_known": "Not known",
  "account.no_statement": "None",
  "account.no_difference": "None",
  "account.nothing_held": "The ledger knows of nothing held here on {day}.",
  "account.differences": "Where a statement and the ledger disagree",
  "account.add_operation": "Add the missing operation",
  "account.says_more":
    "{unit}: the statement of {day} says more than the ledger, {difference}. Something between two statements isn't recorded, or a statement was typed in wrong.",
  "account.says_less":
    "{unit}: the statement of {day} says less than the ledger, {difference}. Something between two statements isn't recorded, or a statement was typed in wrong.",
  "account.by_statements":
    "What this account holds is taken from its latest statement. The operations below are a record, and don't change it.",

  "account_form.title_new": "Add an account",
  "account_form.title_edit": "Change an account",
  "account_form.title_close": "Close an account",
  "account_form.title_correct": "Correct the closing day",
  "account_form.kind": "Kind",
  "account_form.choose_kind": "Choose a kind",
  "account_form.institution": "Institution",
  "account_form.choose_institution": "Choose an institution",
  "account_form.no_institution": "None",
  "account_form.institution_needed":
    "This kind of account needs an institution.",
  "account_form.institution_wallet":
    "Leave it empty for a wallet that no institution keeps.",
  "account_form.institution_pension":
    "Leave it empty if you don't know the provider. You can add it later.",
  "account_form.label": "Label",
  "account_form.label_hint": "What you call it",
  "account_form.currencies": "Currencies",
  "account_form.currencies_hint":
    "Those that you know of now. The list can't be changed later, and it limits nothing: money in any other currency can be recorded all the same.",
  "account_form.currency": "Currency {number}",
  "account_form.choose_currency": "Choose a currency",
  "account_form.add_currency": "Add a currency",
  "account_form.remove_currency": "Remove currency {number}",
  "account_form.country": "Country where it is kept",
  "account_form.choose_country": "Not stated",
  "account_form.opened": "Opened on",
  "account_form.opened_hint": "Leave it empty if you don't know the day.",
  "account_form.opened_kept": "It can be corrected, and not removed.",
  "account_form.followed": "How it is followed",
  "account_form.followed_ledger": "By entries",
  "account_form.followed_snapshot": "By its statements alone",
  "account_form.followed_hint":
    "By entries, what you record changes what it holds. By its statements alone, it holds what the latest statement says. This can't be changed later.",
  "account_form.negative": "It may go below zero",
  "account_form.negative_hint":
    "Such as an account with an overdraft or on margin. This can't be changed later.",
  "account_form.provider": "Pension provider",
  "account_form.choose_provider": "Not known",
  "account_form.closing_day": "Closing day",
  "account_form.closing_hint":
    "The last day of the account. Nothing can happen at it after this day.",
  "account_form.closing_means":
    "Closing an account doesn't delete it. It stays in the list, and its history stays.",
  "account_form.closing_final":
    "A closing can't be undone. The day can be corrected later, and not removed.",
  "account_form.close_button": "Close the account",
  "account_form.sentence": "{label}: {kind}",
  "account_form.named": "Label: {label}",
  "account_form.institution_fact": "Institution: {institution}",
  "account_form.no_institution_fact": "No institution",
  "account_form.followed_fact": "Followed: {how}",
  "account_form.currencies_fact": "Currencies: {currencies}",
  "account_form.no_currencies_fact": "No currencies listed",
  "account_form.country_fact": "Country: {country}",
  "account_form.opened_fact": "Opened on {day}",
  "account_form.opened_unknown": "Opening day not known",
  "account_form.negative_yes": "May go below zero",
  "account_form.negative_no": "May not go below zero",
  "account_form.provider_fact": "Pension provider: {institution}",
  "account_form.provider_unknown": "Pension provider not known",
  "account_form.closing_fact": "Closing day: {day}",
  "account_form.not_closed": "The account isn't closed.",
  "account_form.none_of_label": "The ledger has no account with this label.",

  "terms.title": "Terms on {day}",
  "terms.none": "No terms are in effect on {day}.",
  "terms.effective_on": "In effect since",
  "terms.rate": "Interest rate",
  "terms.percent_per_year": "{rate}% a year",
  "terms.other_unit": "{rate}, in a unit that Portled doesn't know yet",
  "terms.maturity_on": "Matures on",
  "terms.compounding": "Interest on interest",
  "terms.compounding_none": "Never",
  "terms.compounding_daily": "Every day",
  "terms.compounding_monthly": "Every month",
  "terms.compounding_quarterly": "Every three months",
  "terms.compounding_annually": "Every year",
  "terms.top_ups": "Paying in more",
  "terms.top_ups_yes": "Allowed",
  "terms.top_ups_no": "Not allowed",
  "terms.renewal": "At its end",
  "terms.renewal_none": "It isn't renewed",
  "terms.renewal_automatic": "It is renewed by itself",
  "terms.withdrawal": "Taking money out early",
  "terms.withdrawal_allowed": "Allowed",
  "terms.withdrawal_with_penalty": "Allowed, with a penalty",
  "terms.withdrawal_not_allowed": "Not allowed",
  "terms.notes": "Notes",
  "terms.unknown": "Stated in a way that Portled doesn't know yet",
  "terms.payments": "Payments that the terms expect",
  "terms.payment_day": "Due on",
  "terms.payment_kind": "What for",
  "terms.payment_amount": "Amount",
  "terms.payment_interest": "Interest",
  "terms.payment_principal": "The deposit itself",

  "operations.title": "Operations",
  "operations.all_days":
    "Everything recorded at this account, the newest first, whatever date is chosen.",
  "operations.empty": "No operation is recorded at this account yet.",
  "operations.no_older": "Nothing older is recorded at this account.",
  "operations.older": "Older operations",
  "operations.newest": "Back to the newest",

  "operation.cash_in": "Paid in",
  "operation.cash_out": "Paid out",
  "operation.transfer": "Transfer",
  "operation.fx": "Exchange",
  "operation.buy": "Purchase",
  "operation.sell": "Sale",
  "operation.interest": "Interest",
  "operation.dividend": "Dividend",
  "operation.fee": "Fee",
  "operation.tax_withheld": "Tax withheld",
  "operation.restrict": "Blocked",
  "operation.release": "Released",
  "operation.unknown": "An operation of another kind",
  "operation.opening": "Starting point",
  "operation.voided": "Voided, so it doesn't count",
  "operation.to": "To {account}",
  "operation.from": "From {account}",
  "operation.with": "Also at {account}",
  "operation.on_its_way": "On its way, and not received yet",
  "operation.on_its_way_to": "On its way to {account}, and not received yet",
  "operation.leg_on": "On {day}",
  "operation.leg_fee": "Fee",
  "operation.leg_available": "Available",
  "operation.leg_blocked": "Blocked",
  "operation.leg_other": "In another part of the account",

  "operation.leg_later": "On {day}, so it doesn't count yet",
  "operation.leg_counts": "On {day}, after the starting point, so it counts",
  "operation.opened": "Account opened",
  "operation.starts_here":
    "Counted from here. What is older is history and doesn't change the amount.",
  "operation.starts_later":
    "The ledger counts from here, and this is after {day}.",
  "operation.title": "Operation",
  "operation.named": "{type}, {day}",
  "operation.no_longer":
    "This operation was voided, and doesn't count any more.",
  "operation.moves": "What it moves",
  "operation.nothing_moves":
    "The ledger names nothing that this operation moves.",
  "operation.stated_last": "What it stated last",
  "operation.stated_last_help":
    "These amounts were stated before it was voided. They no longer count.",
  "operation.stated_unknown":
    "The ledger doesn't say here what it stated last, or says it in a way that Portled doesn't know yet.",
  "operation.in_between": "Between the two accounts",
  "operation.disclosed": "What the amount is made of",
  "operation.disclosed_help":
    "As the statement discloses it. The amount above has it all in it already.",
  "operation.lots": "Lots",
  "operation.blocks": "What blocks the units",
  "operation.releases": "What releases the units",
  "operation.belongs": "What it belongs to",
  "operation.belongs_to": "The operation that it belongs to",
  "operation.paid_on": "What it is paid on",
  "operation.paid_on_asset": "All operations with {asset}",
  "operation.evidence": "Where it is from",
  "operation.history": "History",

  "role.transfer_out": "Sent",
  "role.transit_in": "On its way",
  "role.transit_out": "Arrived",
  "role.transfer_in": "Received",
  "role.fx_debit": "Given in exchange",
  "role.fx_credit": "Received in exchange",
  "role.purchase": "Bought",
  "role.payment": "Paid",
  "role.sale": "Sold",
  "role.proceeds": "Received for it",
  "role.unknown": "Moved in another way",

  "component.gross": "Before anything was taken off",
  "component.withholding": "Tax withheld",
  "component.fee": "Fee",
  "component.unknown": "Another part",

  "lot.explicit": "Of a lot that was named",
  "lot.opened": "A new lot, which this purchase opened",
  "lot.single_candidate": "Of the only lot that it could be",
  "lot.import": "Of a lot that the import named",
  "lot.unknown": "Of a lot that was found in another way",
  "lot.unresolved": "It isn't known which lots all of these units are from",

  "revision.original": "Recorded",
  "revision.replace": "Corrected",
  "revision.void": "Voided",
  "revision.unknown": "Changed",
  "revision.at": "Revision {number}, {moment}",

  "evidence.by_hand": "Entered by hand",
  "evidence.unclear": "It isn't clear where this is from. Load the page again.",
  "evidence.page": "Page {page}",
  "evidence.sheet": "Sheet {sheet}",
  "evidence.sheet_cells": "Sheet {sheet}, cells {cells}",
  "evidence.sheet_hidden": "On a sheet whose name is hidden",
  "evidence.sheet_hidden_cells":
    "Cells {cells}, on a sheet whose name is hidden",
  "evidence.cells": "Cells {cells}",
  "evidence.row": "Row {row}",
  "evidence.rows": "Rows {first} to {last}",
  "evidence.no_place": "Its place in the document isn't stated",
  "evidence.open_file": "Open file",

  "why.title": "Why this amount",
  "why.known": "Why {amount} {unit}?",
  "why.unknown": "Why isn't it known how much {unit}?",
  "why.nothing": "Why no {unit}?",
  "why.nothing_help": "The ledger knows of nothing held here on {day}.",
  "why.close": "Back to all assets",
  "why.on": "On {day}",
  "why.balance": "The statement that gives the amount",
  "why.record":
    "The amount is that of this statement. The operations below are a record, and don't change it.",
  "why.statement": "The latest statement",
  "why.operations": "Operations",
  "why.operations_help": "Up to {day}, the newest first.",
  "why.empty": "No operation is recorded here up to {day}.",
  "why.no_older": "Nothing older is recorded here.",

  "list.all_days":
    "Everything recorded, the newest first, whatever date is chosen above. Voided operations are here too.",
  "list.filter": "Which operations",
  "list.account": "Account",
  "list.any_account": "All accounts",
  "list.asset": "Asset",
  "list.any_asset": "All assets",
  "list.type": "Type",
  "list.any_type": "All types",
  "list.from": "From",
  "list.to": "To",
  "list.show": "Show",
  "list.not_yours": "You have none like this.",
  "list.empty": "No operation is recorded yet.",
  "list.none_match": "No operation matches.",
  "list.refused": "Nothing is listed until this is chosen anew.",

  "update.all": "Update all",
  "update.title": "Update all rates and prices",
  "update.help":
    "Type what your source states. A row that you leave empty isn't sent.",
  "update.source_hint":
    "Where you found them. It counts for each row without a source of its own.",
  "update.rate_heading": "{asset} in {currency}",
  "update.own_source_rate": "Own source for {asset} in {currency}",
  "update.own_source_price": "Own source for the price of {asset}",
  "update.currency_of": "Currency of the price of {asset}",
  "update.last": "Last: 1 {asset} = {price} {currency}, of {day}",
  "update.none": "There is none on or before {day}.",
  "update.nothing": "There is no rate or price to update on {day}.",
  "update.total": "The total on {day}",
  "update.lacks": "{name}: {reason}",

  "balance.add": "Add a balance",
  "balance.correct": "Correct the balance",
  "balance.title_new": "Add a balance",
  "balance.title_correct": "Correct the balance",
  "balance.held": "{unit} held",
  "balance.day": "Day",
  "balance.day_hint":
    "What it held at the end of this day. The balance at the start of a day is the one at the end of the day before.",
  "balance.purpose": "What it is for",
  "balance.purpose_opening": "The ledger counts from this day",
  "balance.purpose_opening_help":
    "This is the starting point. What happened up to the end of this day is in it already, and what comes later adds to it or takes from it.",
  "balance.purpose_statement": "Compare with this statement",
  "balance.purpose_statement_help":
    "The ledger shows where what it has counted differs from this. It changes nothing.",
  "balance.purpose_statement_replaces_help":
    "This takes away the starting point that it replaces. The ledger then counts from the day the account opened, or from nothing if that day isn't known, so balances that it has worked out can change. It compares this statement with what it counts.",
  "balance.by_statements":
    "This account is followed by its statements, so the statement is the balance, from its day until a later one. Nothing is compared.",
  "balance.source": "Where it is from",
  "balance.source_hint": "Such as the statement or the app that shows it.",
  "balance.document_date": "Date of the document",
  "balance.more": "More",
  "balance.parts_help":
    "Parts of the whole balance. Fill in only what the source states.",
  "balance.available": "Available",
  "balance.blocked": "Blocked",
  "balance.restricted": "Restricted",
  "balance.in_transit": "On its way",
  "balance.reason": "Why it is corrected",
  "balance.part": "{part}: {amount} {unit}",
  "balance.document_on": "Date of the document: {day}",
  "balance.sent": "As it was sent:",
  "balance.reason_hint": "It is kept with the earlier version.",
  "balance.add_label": "A currency or an asset to add",
  "balance.add_choose": "Choose what to add",
  "balance.add_assets": "Your assets",
  "balance.add_button": "Add",
  "balance.opening_there":
    "The starting point is {amount} {unit} at the end of {day}.",
  "balance.adopt": "Count from the earlier day instead",
  "balance.adopt_help":
    "For a day before that one. The ledger then counts from the end of the day here, and the old starting point becomes a statement to compare with.",
  "balance.correct_opening": "Correct the starting point",
  "balance.correct_opening_help":
    "Or, if the starting point is what is wrong, change it and leave this one.",
  "balance.sentence_opening":
    "{amount} {unit} at the end of {day}, as the starting point",
  "balance.sentence_statement":
    "{amount} {unit} at the end of {day}, by a statement",
  "balance.sentence_unknown":
    "{amount} {unit} at the end of {day}, for another purpose",
  "balance.replaced": "The balance that is corrected",
  "balance.superseded": "This balance was already corrected.",
  "balance.correct_current": "Correct the newer one",
  "balance.versions": "This balance and its earlier versions",
  "balance.why": "Why it was changed",
  "balance.demoted":
    "An earlier starting point was adopted, so this one became a statement to compare with.",
  "balance.hidden": "Amounts are hidden. Show them to correct this balance.",

  "shortfall.available":
    "At {place} there would be {amount} {unit} too few at the end of {day}.",
  "shortfall.blocked":
    "At {place} there would be {amount} {unit} too few of the blocked units at the end of {day}.",
  "shortfall.account": "See the account on {day}",

  "refusal.operations": "It would break these operations:",
  "refusal.operation": "{type} on {day}",

  "entry.title": "Add an operation",
  "entry.kind": "What happened",
  "entry.cash_in": "Money in",
  "entry.cash_out": "Money out",
  "entry.transfer": "Transfer",
  "entry.fx": "Exchange",
  "entry.fx_debit": "Money out",
  "entry.fx_credit": "Money in",
  "entry.fx_debit_account": "Account out",
  "entry.fx_debit_currency": "Currency out",
  "entry.fx_debit_amount": "Amount out",
  "entry.fx_debit_day": "Day out",
  "entry.fx_credit_account": "Account in",
  "entry.fx_credit_currency": "Currency in",
  "entry.fx_credit_amount": "Amount in",
  "entry.fx_credit_day": "Day in",
  "entry.fx_credit_day_hint": "Follows the day out until you change it.",
  "entry.fx_fee_day_hint": "Leave blank if it was paid on the day out.",
  "entry.choose_currency": "Choose a currency",
  "entry.fx_sentence":
    "{debit} from {from} on {debitDay} for {credit} into {to} on {creditDay}",
  "account.transit": "Transfers on their way",
  "arrival.title": "It has arrived",
  "arrival.reason": "Reason",
  "arrival.default_reason": "The transfer arrived.",
  "arrival.back": "View the transfer",
  "arrival.closed": "This operation is no longer a pending transfer.",
  "arrival.current_revision": "The ledger now has revision {revision}.",
  "arrival.stale_draft":
    "This draft is for an earlier revision of the transfer.",
  "arrival.apply_latest": "Apply to revision {revision}",
  "arrival.facts": "Transfer facts",
  "entry.from_account": "From account",
  "entry.to_account": "To account",
  "entry.sent_on": "Day sent",
  "entry.received_on": "Day received",
  "entry.receipt": "When was it received?",
  "entry.receipt_same": "Same day",
  "entry.receipt_another": "Another day",
  "entry.receipt_pending": "Not yet received",
  "entry.fees": "Fees",
  "entry.fee_row": "Fee {number}",
  "entry.add_fee": "Add a fee",
  "entry.remove_fee": "Remove fee",
  "entry.fee_account": "Fee account",
  "entry.fee_asset": "Fee asset",
  "entry.fee_amount": "Fee amount",
  "entry.fee_day": "Fee day",
  "entry.fee_day_hint":
    "Leave blank if it was paid on the day the transfer was sent.",
  "entry.transfer_sentence": "{amount} from {from} to {to}, sent on {day}",
  "entry.transfer_received": "Received on {day}",
  "entry.fee_sentence": "Fee of {amount} at {account} on {day}",
  "entry.account": "Account",
  "entry.choose_account": "Choose an account",
  "entry.what": "Currency or asset",
  "entry.choose_what": "Choose a currency or an asset",
  "entry.assets": "Your assets",
  "entry.amount": "Amount",
  "entry.day": "Day",
  "entry.sentence_in": "{amount} {unit} into {place} on {day}",
  "entry.sentence_out": "{amount} {unit} out of {place} on {day}",
  "entry.no_account": "An operation needs an account. Add one first.",

  "held.show": "Show what it held",
  "held.title": "At the end of {day}",
  "held.nothing": "The ledger knows of nothing held there at the end of {day}.",
  "held.unknown": "The ledger can't say now what it held.",

  "rows.done": "Done",
  "rows.done_help": "Done empties the rows. What isn't saved is lost.",
  "rows.nothing": "Nothing was sent, because no row has a number to send.",
  "rows.stopped": "The rows that weren't sent are still here.",
  "rows.read_before":
    "This was read before the last save. Load the page again to see it now.",

  "form.save": "Save",
  "form.save_and_add": "Save and add another",
  "form.save_again": "Save again anyway",
  "form.discard": "Discard",
  "form.look_again": "Look again",
  "form.go_back": "It is saved, go back",
  "form.saving": "Saving",
  "form.finishing": "The save that was interrupted is being finished",
  "form.finished": "The interrupted save was finished, and there is one entry.",
  "form.not_finished":
    "The interrupted save isn't finished, so it isn't known whether it was saved.",
  "form.ledger_down": "The ledger can't be reached.",
  "form.sign_in_down": "Signing in isn't possible now.",
  "form.again_safe": "Sending it again is safe: it is recorded once.",
  "form.earlier_unknown":
    "It isn't known whether an earlier attempt was saved.",
  "form.saved_before":
    "An earlier version of this was saved. What the fields say now wasn't.",
  "form.saved_before_unknown":
    "An earlier version of this was saved, and the ledger doesn't say which entry it is. Look at what is there.",
  "form.saved_version": "What was saved",
  "form.go_to_operation": "Go to the operation",
  "form.go_to_newest": "Show what is there",
  "form.refused_before":
    "The version sent before was refused, and nothing of it was saved:",
  "form.finding_out": "Finding out whether this was saved",
  "form.restored": "This is what you typed before.",
  "form.not_kept":
    "This browser can't keep what you type. It is lost if you leave or reload this page.",
  "form.not_noted":
    "Nothing was sent, because this browser couldn't note it down first.",
  "form.signed_out": "You are being signed out. Nothing was sent.",
  "form.labelled": "{label}: {reason}",
  "form.other_path": "Something that isn't on this form",
  "form.unreachable": "The ledger can't be reached. Nothing was saved.",
  "form.no_sign_in": "Signing in isn't possible now. Nothing was saved.",
  "form.unknown": "It isn't known whether this was saved.",
  "form.not_asked": "The ledger can't be asked now either.",
  "form.current": "What the ledger holds now",
  "form.is_there": "The ledger has it.",
  "form.not_there": "The ledger doesn't have it now.",
  "form.has_now": "As it is now:",
  "form.unchanged": "Nothing was changed.",
  "form.other_person": "Someone else is signed in now. Nothing was saved.",
  "form.other_person_again": "Someone else is signed in now. Nothing was sent.",
  "form.open_again": "Open the form again",
  "form.saved": "Saved",
  "form.saved_previous": "The entry before this one was saved.",
  "form.go_on": "Go on",
  "form.not_counted":
    "Saved. It is of {day}, so it isn't counted on {shown} yet.",
  "form.not_counted_previous":
    "The entry before this one was saved. It is of {day}, so it isn't counted on {shown} yet.",

  "settings.title": "Settings",
  "settings.currency": "Display currency",
  "settings.currency_hint":
    "Values and totals are in it, unless you choose another currency at the top of a screen.",
  "settings.consent": "Allow an outside AI service to read my statements",
  "settings.sentence": "Display currency: {currency}. {consent}",
  "settings.sentence_currency": "Display currency: {currency}.",
  "settings.consent_allowed": "An outside AI service may read your statements.",
  "settings.consent_refused": "No outside AI service may read your statements.",
  /** What the consent means, here and in the question before the first upload. */
  "consent.meaning":
    "Reading a statement sends the text it needs to a model provider outside this system. Without your permission the file is stored, but reading it may fail, and it then has to be uploaded again. You can change this in the settings at any time.",

  "institutions.title": "Institutions",
  "institutions.help": "The banks, brokers and others that you deal with.",
  "institutions.empty": "No institution is recorded yet.",
  "institutions.add": "Add an institution",
  "institutions.listed": "{type}, {country}",
  "institution.title_new": "Add an institution",
  "institution.title_edit": "Change an institution",
  "institution.name": "Name",
  "institution.type": "Type",
  "institution.country": "Country",
  "institution.choose_type": "Choose a type",
  "institution.choose_country": "Choose a country",
  "institution.sentence": "{name}: {type}, {country}",
  "institution.named": "Name: {name}",
  "institution.typed": "Type: {type}",
  "institution.located": "Country: {country}",
  "institution.none_of_name": "The ledger has no institution of this name.",
  "institution.type_bank": "Bank",
  "institution.type_broker": "Broker",
  "institution.type_exchange": "Exchange",
  "institution.type_pension_provider": "Pension provider",
  "institution.type_other": "Something else",
  "institution.type_unknown": "A type that Portled doesn't know yet",

  "typed.empty": "An amount is needed.",
  "typed.other_digits": "Write it with the digits 0 to 9.",
  "typed.letters": "Write digits only, without letters.",
  "typed.sign": "Write it without a sign.",
  "typed.comma_without_point":
    "The comma could mean two things. Write 1300 or 1,300.00 for a thousand and three hundred, and 1.3 for one and three tenths.",
  "typed.comma_after_point":
    "Write the decimals after a point, such as 1300.50.",
  "typed.unreadable":
    "This can't be read as an amount. Write it as in 1300.50.",

  "ledger.unreachable": "The ledger can't be reached",
  "ledger.unreachable_help":
    "Nothing in it can be shown or changed at the moment. Try again in a minute.",
  "ledger.wait": "The ledger asks to wait {seconds} seconds.",
  "access.none": "No access",

  // What codes.ts says for a code of the API.
  "reason.not_understood":
    "The ledger couldn't read this request. The fault is Portled's, not yours.",
  "reason.sign_in": "The ledger doesn't accept this sign-in. Sign in again.",
  "reason.access_denied":
    "You don't have access to Portled. Ask the person who runs it.",
  "reason.account_disabled":
    "Your access to Portled is switched off. Ask the person who runs it.",
  "reason.idempotency_key_reused":
    "This form was already sent with other content.",
  "reason.stale_revision":
    "This was changed in the meantime, so you are looking at an older version.",
  "reason.insufficient_quantity":
    "This would leave less than nothing at the end of a day.",
  "reason.lot_not_available": "A chosen lot doesn't have that many units left.",
  "reason.lot_allocation_conflict":
    "Later operations take units from lots that this would change.",
  "reason.opening_exists":
    "There is already a starting point for this asset in this account.",
  "reason.asset_identifier_exists":
    "Another of your assets already has this identifier.",
  "reason.import_not_in_review":
    "This statement isn't in review now, so it can't be changed.",
  "reason.unresolved_items":
    "Some items of this statement still need a decision.",
  "reason.import_already_committed": "This statement is already recorded.",
  "reason.candidate_already_linked":
    "Another item is already linked to this record.",
  "reason.original_unavailable": "The original file is missing or damaged.",
  "reason.file_too_large": "This file is too large.",
  "reason.validation_error":
    "Some of this can't be taken as it is. The reasons stand with what they are about.",
  "reason.internal_server_error": "Something went wrong in the ledger.",
  "reason.object_store_unavailable":
    "Files can't be uploaded or opened at the moment. Everything else works.",
  "reason.identity_provider_unavailable":
    "The ledger can't check who you are at the moment. Try again soon.",
  "reason.missing": "This is needed.",
  "reason.empty": "This can't be empty.",
  "reason.too_long": "This is too long.",
  "reason.pattern": "This isn't written the way the ledger needs it.",
  "reason.too_small": "This is less than the ledger takes.",
  "reason.too_large": "This is more than the ledger takes.",
  "reason.invalid_decimal": "This isn't a number that the ledger can read.",
  "reason.scale_exceeded": "This has more digits than the ledger keeps.",
  "reason.invalid_date": "The calendar doesn't have this day.",
  "reason.unknown_currency": "The ledger doesn't know this currency.",
  "reason.unknown_country": "The ledger doesn't know this country.",
  "reason.invalid_isin": "This isn't a valid ISIN.",
  "reason.closed_before_opened":
    "The account would be closed before it was opened.",
  "reason.institution_change_forbidden":
    "An account can't move to another institution.",
  "reason.not_a_term_deposit": "Only a term deposit has such terms.",
  "reason.received_before_sent": "This is before the day it was sent.",
  "reason.settled_before_traded": "This is before the day of the trade.",
  "reason.not_positive": "This has to be more than zero.",
  "reason.below_zero": "This can't be less than zero.",
  "reason.duplicate_lot": "This lot is chosen twice.",
  "reason.lots_exceed_quantity":
    "The chosen lots come to more than the whole quantity.",
  "reason.not_before_opening":
    "This has to be before the present starting point.",
  "reason.ambiguous_asset":
    "This names both an asset and a currency. Only one of them can be meant.",
  "reason.account_not_opened": "The account wasn't open yet on this day.",
  "reason.account_closed": "The account was closed by this day.",
  "reason.legs_before_opening": "The account has operations before this day.",
  "reason.legs_after_closing": "The account has operations after this day.",
  "reason.snapshots_before_opening":
    "The account has a balance that is too early for this day.",
  "reason.snapshots_after_closing": "The account has a balance after this day.",
  "reason.same_account": "This is the account it is sent from.",
  "reason.fiat_asset":
    "Currencies aren't bought or sold here. Enter an exchange.",
  "reason.same_currency": "A currency has no rate to itself.",
  "reason.already_superseded":
    "This balance was already corrected. Correct the newer one.",
  "reason.breakdown_mismatch": "The parts don't fit the whole balance.",
  "reason.in_transit_at_account":
    "What is on its way belongs to its transfer, and not to an account.",
  "reason.empty_file": "This file is empty.",
  "reason.not_applicable": "This doesn't apply to such an item.",
  "reason.not_classified": "First say what kind of item this is.",
  "reason.not_joinable":
    "These two items can't be the two sides of one transfer or exchange.",
  "reason.not_active":
    "This record was voided or replaced, so nothing can be linked to it.",
  "reason.unknown_account_ref": "The statement doesn't name such an account.",
  "reason.unknown_asset": "This doesn't lead to exactly one of your assets.",
  "reason.duplicate_terms":
    "Several items give terms for this account and this day. Only one can be recorded.",
  "reason.not_taken": "The ledger doesn't take this value.",
  "reason.unknown":
    "The ledger refused this, for a reason that Portled doesn't know yet.",

  "failure.unsupported_format":
    "This kind of file can't be read. Upload a PDF, CSV, XLS or XLSX file.",
  "failure.xls_is_html":
    "This file is named .xls and holds a web page. Save it as XLSX or CSV, and upload that.",
  "failure.password_protected":
    "This file has a password. Remove the password, and upload the file again.",
  "failure.corrupt_file":
    "This file is damaged. Get it from the institution again, and upload that.",
  "failure.empty_document": "This file has no pages, sheets or rows.",
  "failure.no_text_after_ocr":
    "No text was found in this file. A clearer scan may help.",
  "failure.document_too_large":
    "This file has too many pages or rows. Split it, and upload the parts.",
  "failure.model_refused":
    "The service that reads statements declined this file.",
  "failure.cloud_processing_disabled":
    "Only a service outside can read this file, and you haven't allowed that.",
  "failure.original_unavailable":
    "The uploaded file is missing or damaged. Upload it again.",
  "failure.extraction_retries_exhausted":
    "Reading this file failed several times, for technical reasons. Upload it again later.",
  "failure.unknown":
    "This file couldn't be read, for a reason that Portled doesn't know yet.",

  "issue.invalid_value": "A value here can't be recorded as it was read.",
  "issue.currency_ambiguous": "The currency isn't clear.",
  "issue.sign_mismatch":
    "The direction doesn't fit the amount, or the kind of item.",
  "issue.reconciliation_discrepancy":
    "The balances of the statement and its items don't add up.",
  "issue.reconciliation_insufficient_data":
    "This can't be checked against the balances of the statement.",
  "issue.evidence_missing":
    "Not every value here has a place in the statement that shows it.",
  "issue.account_unmapped":
    "It isn't known yet which of your accounts this belongs to.",
  "issue.ocr_correction_unconfirmed":
    "A value differs from the text of the scan, and a second look didn't confirm it.",
  "issue.model_retry_exhausted":
    "A value is still in doubt after a second reading.",
  "issue.ambiguous_layout":
    "It isn't clear what a column of the statement means.",
  "issue.unknown":
    "Something here isn't certain. Compare it with the statement.",
  "issue.value.scale_exceeded": "It has more digits than the ledger keeps.",
  "issue.value.invalid_date": "The calendar doesn't have this day.",
  "issue.uncounted.account": "This item doesn't name its account.",
  "issue.uncounted.amount": "This item has no amount that can be counted.",
  "issue.uncounted.currency": "The currency of this item isn't clear.",
  "issue.uncounted.sign": "This item doesn't say whether it goes in or out.",
  "issue.uncounted.components":
    "It isn't clear how the parts of this item make up its amount.",
  "issue.uncounted.unclassified": "It isn't known what kind of item this is.",
  "issue.uncounted.section":
    "It isn't known to which part of the statement this item belongs.",
  "issue.unstated.opening": "No opening balance is stated.",
  "issue.unstated.closing": "No closing balance is stated.",
  "issue.unstated.opening_and_closing":
    "Neither an opening nor a closing balance is stated.",
  "issue.conflicting.opening": "Two different opening balances are stated.",
  "issue.conflicting.closing": "Two different closing balances are stated.",
  "issue.conflicting.opening_and_closing":
    "Different opening balances are stated, and different closing balances too.",
} as const;
