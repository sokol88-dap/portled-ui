import { expect, type Page } from "@playwright/test";

import type {
  Account,
  AccountChanges,
  AccountKindInput,
  NewAccount,
} from "../../app/contract/api";
import { reasonText } from "../../app/text/codes";
import { text } from "../../app/text/text";
import {
  ACCOUNT,
  day,
  holds,
  id,
  type Portfolio,
  portfolio,
} from "../support/portfolio";
import { Refusal, type StandInApi } from "../support/stand-in-api";
import type { Person } from "../support/visitor";
import { ownServer } from "./own-server";
import { checkScreen, open, untilHydrated } from "./screen";
import { test } from "./test";

const POST = "POST /accounts";
const PATCH = "PATCH /accounts/{account_id}";
const ONE = "GET /accounts/{account_id}";
const LIST = "/accounts?on=2026-10-31";
const NEW = "/accounts/new?return_to=%2Faccounts&on=2026-10-31";
/** Bank A and Pension fund P of the made-up portfolio. */
const BANK_A = id(1);
const PENSION_P = id(4);

const pageOfAccount = (account: string) => `/accounts/${account}?on=2026-10-31`;
const formOf = (account: string, form: "edit" | "close") =>
  `/accounts/${account}/${form}?return_to=%2Faccounts%2F${account}&on=2026-10-31`;
const EDIT = formOf(ACCOUNT.current, "edit");
const CLOSE = formOf(ACCOUNT.current, "close");

const heading = (page: Page) => page.getByRole("heading", { level: 1 });
const main = (page: Page) => page.getByRole("main");
const button = (page: Page, name: string) =>
  main(page).getByRole("button", { name, exact: true });
const link = (page: Page, name: string) =>
  page.getByRole("link", { name, exact: true });
const choice = (page: Page, name: string) =>
  main(page).getByRole("combobox", { name, exact: true });

const kind = (page: Page) => choice(page, text("account_form.kind"));
const institution = (page: Page) =>
  choice(page, text("account_form.institution"));
const provider = (page: Page) => choice(page, text("account_form.provider"));
const country = (page: Page) => choice(page, text("account_form.country"));
const followed = (page: Page) => choice(page, text("account_form.followed"));
const currency = (page: Page, number: number) =>
  choice(page, text("account_form.currency", { number }));
const currencies = (page: Page) =>
  main(page).getByRole("group", { name: text("account_form.currencies") });
const addCurrency = (page: Page) =>
  button(page, text("account_form.add_currency"));
const removeCurrency = (page: Page, number: number) =>
  button(page, text("account_form.remove_currency", { number }));
const label = (page: Page) =>
  main(page).getByRole("textbox", { name: text("account_form.label") });
const opened = (page: Page) =>
  main(page).getByLabel(text("account_form.opened"), { exact: true });
const closing = (page: Page) =>
  main(page).getByLabel(text("account_form.closing_day"), { exact: true });
const negative = (page: Page) =>
  main(page).getByRole("checkbox", { name: text("account_form.negative") });

const save = (page: Page) => button(page, text("form.save"));
const close = (page: Page) => button(page, text("account_form.close_button"));
const saveAgain = (page: Page) => button(page, text("form.save_again"));
const discard = (page: Page) => button(page, text("form.discard"));
const goBack = (page: Page) => button(page, text("form.go_back"));
const lookAgain = (page: Page) => button(page, text("form.look_again"));
const current = (page: Page) =>
  page.getByRole("region", { name: text("form.current") });
const saved = (page: Page) =>
  page.getByRole("status").getByText(text("form.saved"), { exact: true });

/** The account as the ledger answers with it once it is made. */
function made(number: number, sent: NewAccount): Account {
  return {
    id: id(number),
    institution_id: sent.institution_id ?? null,
    kind: sent.kind,
    label: sent.label,
    tracking_mode: sent.tracking_mode,
    currencies: [...new Set(sent.currencies)].sort(),
    custody_country: sent.custody_country ?? null,
    opened_on: sent.opened_on ?? null,
    closed_on: null,
    allow_negative: sent.allow_negative ?? false,
    status: "open",
    terms: null,
  };
}

/** Changes one account in place, because the stand-in answers from this very list. */
function changes(
  mine: Portfolio,
  account: string,
  changed: Partial<Account>,
): Account {
  const index = mine.accounts.findIndex((it) => it.id === account);
  const before = mine.accounts[index];
  if (before === undefined) throw new Refusal(404, "not_found");
  const after = { ...before, ...changed };
  mine.accounts[index] = after;
  return after;
}

/** The made-up portfolio, whose accounts can be opened and changed. */
function ledger(
  api: StandInApi,
  person: Person,
  mine: Portfolio = portfolio(),
): Portfolio {
  holds(api, person, mine);
  const as = api.for(person.subject);
  let count = 0;
  // With the accounts that are made meanwhile.
  as.answers("GET /accounts", () => mine.accounts);
  as.answers(POST, ({ body }) => {
    // The stand-in has held it against the contract.
    const one = made(70 + count++, body as NewAccount);
    mine.accounts.push(one);
    return one;
  });
  as.answers(PATCH, ({ path, body }) => {
    // No test here sends terms, which a record has in another shape.
    const changed = body as Omit<AccountChanges, "terms">;
    return changes(mine, path.account_id ?? "", changed);
  });
  return mine;
}

/** A portfolio with one account that is changed before the ledger has it. */
function ledgerWith(
  api: StandInApi,
  person: Person,
  account: string,
  changed: Partial<Account>,
): Portfolio {
  const mine = portfolio();
  changes(mine, account, changed);
  return ledger(api, person, mine);
}

const bodies = (api: StandInApi, { subject }: Person, call: string) =>
  api
    .requests(subject)
    .filter((it) => it.call === call)
    .map(({ body }) => body);
const labelled = (mine: Portfolio, wanted: string) =>
  mine.accounts.filter((it) => it.label === wanted);

/** A bank account at Bank A, with all that has to be chosen. */
async function fill(page: Page): Promise<void> {
  await kind(page).selectOption("bank");
  await institution(page).selectOption(BANK_A);
  await label(page).fill("Everyday");
}
const MADE: NewAccount = {
  kind: "bank",
  institution_id: BANK_A,
  label: "Everyday",
  tracking_mode: "ledger",
  allow_negative: false,
};

async function choosesCurrencies(
  page: Page,
  ...codes: readonly string[]
): Promise<void> {
  for (const [index, code] of codes.entries()) {
    await addCurrency(page).click();
    await currency(page, index + 1).selectOption(code);
  }
}

const OF_EACH_KIND: readonly {
  what: AccountKindInput;
  enter: (page: Page) => Promise<void>;
  sent: NewAccount;
}[] = [
  {
    what: "bank",
    async enter(page) {
      await institution(page).selectOption(BANK_A);
      await choosesCurrencies(page, "GEL");
      await opened(page).fill("2026-01-15");
      await negative(page).check();
    },
    sent: {
      kind: "bank",
      institution_id: BANK_A,
      label: "Everyday",
      tracking_mode: "ledger",
      currencies: ["GEL"],
      opened_on: day("2026-01-15"),
      allow_negative: true,
    },
  },
  {
    what: "term_deposit",
    async enter(page) {
      await institution(page).selectOption(BANK_A);
      await choosesCurrencies(page, "USD", "GEL");
    },
    sent: {
      kind: "term_deposit",
      institution_id: BANK_A,
      label: "Everyday",
      tracking_mode: "ledger",
      currencies: ["USD", "GEL"],
      allow_negative: false,
    },
  },
  {
    what: "wallet",
    async enter(page) {
      await country(page).selectOption("GE");
    },
    sent: {
      kind: "wallet",
      label: "Everyday",
      tracking_mode: "ledger",
      custody_country: "GE",
      allow_negative: false,
    },
  },
  {
    what: "exchange",
    async enter(page) {
      await institution(page).selectOption(id(2));
    },
    sent: {
      kind: "exchange",
      institution_id: id(2),
      label: "Everyday",
      tracking_mode: "ledger",
      allow_negative: false,
    },
  },
  {
    what: "brokerage",
    async enter(page) {
      await institution(page).selectOption(id(3));
      await choosesCurrencies(page, "RUB");
      await followed(page).selectOption("snapshot");
    },
    sent: {
      kind: "brokerage",
      institution_id: id(3),
      label: "Everyday",
      tracking_mode: "snapshot",
      currencies: ["RUB"],
      allow_negative: false,
    },
  },
  {
    // Nobody knows the provider of this one.
    what: "pension",
    async enter(page) {
      await choosesCurrencies(page, "RUB");
    },
    sent: {
      kind: "pension",
      label: "Everyday",
      tracking_mode: "snapshot",
      currencies: ["RUB"],
      allow_negative: false,
    },
  },
];

for (const { what, enter, sent } of OF_EACH_KIND)
  test(`an account of the kind ${what} is opened from the list`, async ({
    page,
    api,
    person,
  }) => {
    ledger(api, person);
    await open(page, LIST);
    await link(page, text("accounts.add")).click();
    await expect(page).toHaveURL(NEW);
    await expect(heading(page)).toHaveText(text("account_form.title_new"));
    await kind(page).selectOption(what);
    await label(page).fill("Everyday");
    await enter(page);
    await checkScreen(page);
    await save(page).click();

    await expect(page).toHaveURL(LIST);
    await expect(link(page, "Everyday")).toBeVisible();
    await expect(saved(page)).toBeVisible();
    expect(bodies(api, person, POST)).toEqual([sent]);
  });

test("what can't be changed later is said where it is chosen", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, NEW);
  await expect(followed(page)).toHaveAccessibleDescription(
    text("account_form.followed_hint"),
  );
  await expect(negative(page)).toHaveAccessibleDescription(
    text("account_form.negative_hint"),
  );
  await expect(currencies(page)).toHaveAccessibleDescription(
    text("account_form.currencies_hint"),
  );
});

test("the institution is marked as the kind suggests", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, NEW);
  await expect(institution(page)).toHaveAccessibleDescription("");
  for (const needs of ["bank", "term_deposit", "exchange", "brokerage"]) {
    await kind(page).selectOption(needs);
    await expect(institution(page)).toHaveAccessibleDescription(
      text("account_form.institution_needed"),
    );
  }
  await kind(page).selectOption("wallet");
  await expect(institution(page)).toHaveAccessibleDescription(
    text("account_form.institution_wallet"),
  );
  await kind(page).selectOption("pension");
  await expect(institution(page)).toHaveAccessibleDescription(
    text("account_form.institution_pension"),
  );
});

test("a pension is followed by its statements first, and a choice stays", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, NEW);
  await expect(followed(page)).toHaveValue("ledger");
  await kind(page).selectOption("pension");
  await expect(followed(page)).toHaveValue("snapshot");
  await expect(followed(page).getByRole("option")).toHaveText([
    text("account_form.followed_snapshot"),
    text("account_form.followed_ledger"),
  ]);
  await kind(page).selectOption("bank");
  await expect(followed(page)).toHaveValue("ledger");
  await expect(followed(page).getByRole("option")).toHaveText([
    text("account_form.followed_ledger"),
    text("account_form.followed_snapshot"),
  ]);

  await kind(page).selectOption("pension");
  await followed(page).selectOption("ledger");
  await kind(page).selectOption("wallet");
  await kind(page).selectOption("pension");
  await expect(followed(page)).toHaveValue("ledger");
});

test("the country is asked for a wallet, and another kind doesn't send it", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, NEW);
  await expect(country(page)).toHaveCount(0);
  await kind(page).selectOption("wallet");
  await country(page).selectOption("GE");
  await kind(page).selectOption("bank");
  await expect(country(page)).toHaveCount(0);
  await institution(page).selectOption(BANK_A);
  await label(page).fill("Everyday");
  await save(page).click();
  await expect(page).toHaveURL(LIST);
  expect(bodies(api, person, POST)).toEqual([MADE]);
});

test("currencies are added and taken away, and an empty one isn't sent", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, NEW);
  await fill(page);
  await addCurrency(page).click();
  await expect(currency(page, 1)).toBeFocused();
  // The person's own come first.
  await expect(currency(page, 1).locator("optgroup").first()).toHaveAttribute(
    "label",
    text("view.own_currencies"),
  );
  await currency(page, 1).selectOption("CHF");
  await addCurrency(page).click();
  await save(page).click();
  await expect(currency(page, 2)).toHaveAccessibleDescription(
    reasonText("missing"),
  );
  await expect(currency(page, 2)).toBeFocused();
  expect(bodies(api, person, POST)).toEqual([]);

  await currency(page, 2).selectOption("JPY");
  await removeCurrency(page, 1).click();
  await expect(addCurrency(page)).toBeFocused();
  await expect(currency(page, 1)).toHaveValue("JPY");
  await expect(currency(page, 2)).toHaveCount(0);
  await save(page).click();
  await expect(page).toHaveURL(LIST);
  expect(bodies(api, person, POST)).toEqual([{ ...MADE, currencies: ["JPY"] }]);
});

test("a double click takes away one currency, and adds one", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, NEW);
  await fill(page);
  await choosesCurrencies(page, "USD", "GEL", "CHF");
  // The next one moves up under the pointer, with a button of its own.
  await removeCurrency(page, 1).dblclick();
  await expect(currency(page, 1)).toHaveValue("GEL");
  await expect(currency(page, 2)).toHaveValue("CHF");
  await expect(currency(page, 3)).toHaveCount(0);
  // The keyboard still takes one away.
  await removeCurrency(page, 1).press("Enter");
  await expect(currency(page, 1)).toHaveValue("CHF");
  await expect(currency(page, 2)).toHaveCount(0);

  await addCurrency(page).dblclick();
  await expect(currency(page, 2)).toHaveValue("");
  await expect(currency(page, 3)).toHaveCount(0);
  await currency(page, 2).selectOption("JPY");
  await save(page).click();
  await expect(page).toHaveURL(LIST);
  expect(bodies(api, person, POST)).toEqual([
    { ...MADE, currencies: ["CHF", "JPY"] },
  ]);
});

test("what is missing sends nothing", async ({ page, api, person }) => {
  ledger(api, person);
  await open(page, NEW);
  await save(page).click();
  await expect(kind(page)).toHaveAccessibleDescription(reasonText("missing"));
  await expect(label(page)).toHaveAccessibleDescription(
    `${reasonText("missing")} ${text("account_form.label_hint")}`,
  );
  await expect(kind(page)).toBeFocused();
  expect(bodies(api, person, POST)).toEqual([]);
});

test("the ledger says that an institution is missing, beside the institution", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  api.for(person.subject).refuses(POST, 422, "validation_error", {
    fields: [{ path: "institution_id", reason: "missing" }],
  });
  await open(page, NEW);
  await kind(page).selectOption("bank");
  await label(page).fill("Everyday");
  await save(page).click();

  await expect(institution(page)).toBeFocused();
  await expect(institution(page)).toHaveAccessibleDescription(
    `${reasonText("missing")} ${text("account_form.institution_needed")}`,
  );
  expect(bodies(api, person, POST)).toEqual([
    {
      kind: "bank",
      label: "Everyday",
      tracking_mode: "ledger",
      allow_negative: false,
    },
  ]);
  await checkScreen(page, { refused: 422 });
});

test("an unknown currency and country stand beside their fields, and the rest at the top", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  api.for(person.subject).refuses(POST, 422, "validation_error", {
    fields: [
      { path: "currencies.1", reason: "unknown_currency" },
      { path: "custody_country", reason: "unknown_country" },
      { path: "currencies", reason: "too_long" },
      { path: "somewhere.else", reason: "missing" },
    ],
  });
  await open(page, NEW);
  await kind(page).selectOption("wallet");
  await label(page).fill("Wallet 2");
  await country(page).selectOption("GE");
  await choosesCurrencies(page, "GEL", "USD");
  await save(page).click();

  await expect(currency(page, 2)).toHaveAccessibleDescription(
    reasonText("unknown_currency"),
  );
  await expect(currency(page, 1)).toHaveAccessibleDescription("");
  await expect(country(page)).toHaveAccessibleDescription(
    reasonText("unknown_country"),
  );
  const top = page.getByRole("alert");
  await expect(top).toContainText(
    text("form.labelled", {
      label: text("account_form.currencies"),
      reason: reasonText("too_long"),
    }),
  );
  await expect(top).toContainText(
    text("form.labelled", {
      label: text("form.other_path"),
      reason: reasonText("missing"),
    }),
  );
  await checkScreen(page, { refused: 422 });
});

test("a refusal for a field that isn't on the screen goes to the top", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  api.for(person.subject).refuses(POST, 422, "validation_error", {
    fields: [{ path: "custody_country", reason: "unknown_country" }],
  });
  await open(page, NEW);
  await fill(page);
  await save(page).click();
  await expect(page.getByRole("alert")).toContainText(
    text("form.labelled", {
      label: text("account_form.country"),
      reason: reasonText("unknown_country"),
    }),
  );
});

for (const { status, reason, title } of [
  { status: 403, reason: "access_denied", title: text("access.none") },
  { status: 404, reason: "not_found", title: text("error.not_found") },
] as const)
  test(`a ${status} for a new account is a page, and the text stays`, async ({
    page,
    api,
    person,
  }) => {
    ledger(api, person);
    api.for(person.subject).refuses(POST, status, reason);
    await open(page, NEW);
    await fill(page);
    await choosesCurrencies(page, "GEL");
    await negative(page).check();
    await save(page).click();
    await expect(heading(page)).toHaveText(title);

    ledger(api, person);
    await open(page, NEW);
    await expect(label(page)).toHaveValue("Everyday");
    await expect(currency(page, 1)).toHaveValue("GEL");
    await expect(negative(page)).toBeChecked();
    await expect(current(page)).toHaveCount(0);
    await expect(save(page)).toBeEnabled();
  });

test("if the ledger can't be reached, no account was made", async ({
  page,
  api,
  person,
}) => {
  const mine = ledger(api, person);
  await open(page, NEW);
  await fill(page);
  await api.refuseConnections();
  await save(page).click();
  await expect(page.getByRole("alert")).toHaveText(text("form.unreachable"));
  await api.acceptConnections();
  await save(page).click();
  await expect(page).toHaveURL(LIST);
  expect(labelled(mine, "Everyday")).toHaveLength(1);
});

test("a double click makes one account, and a reload and the back button none", async ({
  page,
  api,
  person,
}) => {
  const mine = ledger(api, person);
  await open(page, LIST);
  await link(page, text("accounts.add")).click();
  await fill(page);
  await save(page).dblclick();
  await expect(page).toHaveURL(LIST);
  await page.reload();
  await untilHydrated(page);
  await page.goBack();
  await expect(heading(page)).toHaveText(text("accounts.title"));
  expect(bodies(api, person, POST)).toHaveLength(1);
  expect(labelled(mine, "Everyday")).toHaveLength(1);
});

for (const isThere of [true, false]) {
  const fate = isThere ? "made" : "not made";

  test(`the answer is lost, and the account was ${fate}`, async ({
    page,
    api,
    person,
  }) => {
    const mine = ledger(api, person);
    await open(page, NEW);
    await fill(page);
    // The ledger keeps them by the alphabet, and each once.
    await choosesCurrencies(page, "USD", "GEL", "USD");
    api.closeAfterRequest(POST);
    if (isThere)
      mine.accounts.push(
        made(70, { ...MADE, currencies: ["USD", "GEL", "USD"] }),
      );
    await save(page).click();

    await expect(page.getByRole("alert")).toContainText(text("form.unknown"));
    await expect(current(page)).toContainText(
      text(isThere ? "form.is_there" : "form.not_there"),
    );
    await expect(goBack(page)).toHaveCount(isThere ? 1 : 0);
    await expect(isThere ? saveAgain(page) : save(page)).toBeEnabled();
    expect(bodies(api, person, POST)).toHaveLength(1);
    await checkScreen(page, { refused: 502 });

    if (isThere) await goBack(page).click();
    else await save(page).click();
    await expect(page).toHaveURL(LIST);
    await expect(link(page, "Everyday")).toHaveCount(1);
    expect(labelled(mine, "Everyday")).toHaveLength(1);
  });

  test(`the page is reloaded while an account is being made, and it was ${fate}`, async ({
    page,
    api,
    person,
  }) => {
    const mine = ledger(api, person);
    await open(page, NEW);
    await fill(page);
    const lost = api.hangAfterRequest(POST);
    await save(page).click();
    await lost.reached;
    if (isThere) mine.accounts.push(made(70, MADE));
    await page.reload();
    await untilHydrated(page);

    await expect(current(page)).toContainText(
      text(isThere ? "form.is_there" : "form.not_there"),
    );
    await expect(label(page)).toHaveValue("Everyday");
    expect(bodies(api, person, POST)).toHaveLength(1);
  });
}

test("an account of the same label that differs isn't taken for the new one", async ({
  page,
  api,
  person,
}) => {
  const mine = ledger(api, person);
  mine.accounts.push(made(60, { ...MADE, currencies: ["CHF"] }));
  await open(page, NEW);
  await fill(page);
  await choosesCurrencies(page, "GEL");
  api.closeAfterRequest(POST);
  await save(page).click();

  await expect(current(page)).toContainText(text("form.not_there"));
  await expect(current(page)).toContainText(
    text("account_form.currencies_fact", { currencies: "CHF" }),
  );
});

test("a closed account of the same label isn't taken for the new one, and is shown as closed", async ({
  page,
  api,
  person,
}) => {
  const mine = ledger(api, person);
  mine.accounts.push({
    ...made(60, MADE),
    closed_on: day("2026-01-31"),
    status: "closed",
  });
  await open(page, NEW);
  await fill(page);
  api.closeAfterRequest(POST);
  await save(page).click();

  await expect(current(page)).toContainText(text("form.not_there"));
  const closed = text("date.day", {
    day: 31,
    month: text("month.january"),
    year: 2026,
  });
  await expect(current(page).getByRole("listitem")).toContainText(
    text("account_form.closing_fact", { day: closed }),
  );
  await expect(goBack(page)).toHaveCount(0);
  await checkScreen(page, { refused: 502 });
  await save(page).click();
  await expect(page).toHaveURL(LIST);
  expect(bodies(api, person, POST)).toEqual([MADE, MADE]);
  expect(labelled(mine, "Everyday")).toHaveLength(2);
});

test("if the ledger can't be asked either, only another look is offered", async ({
  page,
  api,
  person,
}) => {
  const mine = ledger(api, person);
  await open(page, NEW);
  await fill(page);
  api.closeAfterRequest(POST);
  api.for(person.subject).sends("GET /accounts", 500, "{}");
  await save(page).click();

  await expect(page.getByRole("alert")).toContainText(text("form.not_asked"));
  await expect(save(page)).toBeDisabled();
  await expect(discard(page)).toBeDisabled();
  ledger(api, person, mine);
  await lookAgain(page).click();
  await expect(current(page)).toContainText(text("form.not_there"));
  await expect(save(page)).toBeEnabled();
  expect(bodies(api, person, POST)).toHaveLength(1);
});

test("if the session is gone when an account is sent, it is shown and not sent", async ({
  page,
  context,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, NEW);
  await fill(page);
  await context.clearCookies({ name: "portled_ui_session" });
  await save(page).click();

  await expect(page.getByText(text("form.restored"))).toBeVisible();
  await expect(current(page)).toContainText(text("form.not_there"));
  await expect(label(page)).toHaveValue("Everyday");
  expect(bodies(api, person, POST)).toEqual([]);
});

test("the server is killed while an account is being made", async ({
  page,
  api,
}) => {
  const own = await ownServer(api);
  try {
    const { person } = own;
    const mine = ledger(api, person);
    await open(page, own.publicUrl + NEW);
    await fill(page);
    const lost = api.hangAfterRequest(POST);
    await save(page).click();
    await lost.reached;
    const start = await own.restarts();
    mine.accounts.push(made(70, MADE));
    await expect(heading(page)).toHaveText(text("error.general"));
    await start();
    await link(page, text("action.try_again")).click();

    await expect(current(page)).toContainText(text("form.is_there"));
    await goBack(page).click();
    await expect(page).toHaveURL(own.publicUrl + LIST);
    expect(bodies(api, person, POST)).toHaveLength(1);
  } finally {
    await own.stop();
  }
});

test("a reload keeps what was chosen, and Discard goes back without it", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, NEW);
  await fill(page);
  await choosesCurrencies(page, "GEL", "USD");
  await negative(page).check();
  await page.reload();
  await untilHydrated(page);
  await expect(label(page)).toHaveValue("Everyday");
  await expect(currency(page, 2)).toHaveValue("USD");
  await expect(negative(page)).toBeChecked();
  await discard(page).click();
  await expect(page).toHaveURL(LIST);
  await open(page, NEW);
  await expect(label(page)).toHaveValue("");
  await expect(currency(page, 1)).toHaveCount(0);
  expect(bodies(api, person, POST)).toEqual([]);
});

test("an account is renamed and given its opening day, and only that is sent", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, pageOfAccount(ACCOUNT.current));
  await link(page, text("account.edit")).click();
  await expect(page).toHaveURL(EDIT);
  await expect(heading(page)).toHaveText(text("account_form.title_edit"));
  await expect(main(page)).toContainText("Bank A, Current");
  await expect(label(page)).toHaveValue("Current");
  await expect(opened(page)).toHaveValue("");
  await expect(provider(page)).toHaveCount(0);
  await checkScreen(page);
  await label(page).fill("Current GEL");
  await opened(page).fill("2026-01-02");
  await save(page).click();

  await expect(page).toHaveURL(pageOfAccount(ACCOUNT.current));
  await expect(heading(page)).toHaveText("Current GEL");
  await expect(saved(page)).toBeVisible();
  expect(bodies(api, person, PATCH)).toEqual([
    { label: "Current GEL", opened_on: "2026-01-02" },
  ]);
});

test("without a change nothing is sent", async ({ page, api, person }) => {
  ledger(api, person);
  await open(page, EDIT);
  await save(page).click();
  await expect(page).toHaveURL(pageOfAccount(ACCOUNT.current));
  expect(bodies(api, person, PATCH)).toEqual([]);
});

test("only a pension without a provider can be given one", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, formOf(ACCOUNT.pension, "edit"));
  await expect(label(page)).toHaveValue("Savings plan");
  await expect(provider(page)).toHaveCount(0);
  await open(page, formOf(ACCOUNT.wallet, "edit"));
  await expect(provider(page)).toHaveCount(0);

  ledgerWith(api, person, ACCOUNT.pension, { institution_id: null });
  await open(page, formOf(ACCOUNT.pension, "edit"));
  await expect(provider(page)).toHaveValue("");
  await checkScreen(page);
  await provider(page).selectOption(PENSION_P);
  await save(page).click();
  await expect(page).toHaveURL(pageOfAccount(ACCOUNT.pension));
  expect(bodies(api, person, PATCH)).toEqual([{ institution_id: PENSION_P }]);
});

test("after a lost answer, a provider that was recorded is there", async ({
  page,
  api,
  person,
}) => {
  const mine = ledgerWith(api, person, ACCOUNT.pension, {
    institution_id: null,
  });
  await open(page, formOf(ACCOUNT.pension, "edit"));
  await provider(page).selectOption(PENSION_P);
  api.closeAfterRequest(PATCH);
  changes(mine, ACCOUNT.pension, { institution_id: PENSION_P });
  await save(page).click();

  await expect(current(page)).toContainText(text("form.is_there"));
  await expect(current(page)).toContainText("Pension fund P");
  await goBack(page).click();
  await expect(page).toHaveURL(pageOfAccount(ACCOUNT.pension));
  expect(bodies(api, person, PATCH)).toHaveLength(1);
});

test("an opening day that was recorded without an answer can't be emptied", async ({
  page,
  api,
  person,
}) => {
  const mine = ledger(api, person);
  await open(page, EDIT);
  await opened(page).fill("2026-01-02");
  api.closeAfterRequest(PATCH);
  changes(mine, ACCOUNT.current, { opened_on: day("2026-01-02") });
  await save(page).click();
  await expect(current(page)).toContainText(text("form.is_there"));
  await expect(opened(page)).toHaveAccessibleDescription(
    text("account_form.opened_kept"),
  );

  await opened(page).fill("");
  await save(page).click();
  await expect(opened(page)).toHaveAccessibleDescription(
    `${reasonText("missing")} ${text("account_form.opened_kept")}`,
  );
  await expect(opened(page)).toBeFocused();
  await expect(page).toHaveURL(EDIT);
  expect(bodies(api, person, PATCH)).toEqual([{ opened_on: "2026-01-02" }]);
});

test("a provider that was recorded without an answer can't be taken back", async ({
  page,
  api,
  person,
}) => {
  const mine = ledgerWith(api, person, ACCOUNT.pension, {
    institution_id: null,
  });
  await open(page, formOf(ACCOUNT.pension, "edit"));
  await provider(page).selectOption(PENSION_P);
  api.closeAfterRequest(PATCH);
  changes(mine, ACCOUNT.pension, { institution_id: PENSION_P });
  await save(page).click();
  await expect(current(page)).toContainText(text("form.is_there"));

  await provider(page).selectOption("");
  await save(page).click();
  await expect(provider(page)).toHaveAccessibleDescription(
    reasonText("missing"),
  );
  await expect(provider(page)).toBeFocused();
  await expect(page).toHaveURL(formOf(ACCOUNT.pension, "edit"));
  expect(bodies(api, person, PATCH)).toEqual([{ institution_id: PENSION_P }]);
});

for (const reason of [
  "legs_before_opening",
  "snapshots_before_opening",
  "closed_before_opened",
] as const)
  test(`${reason} stands beside the opening day`, async ({
    page,
    api,
    person,
  }) => {
    ledger(api, person);
    api.for(person.subject).refuses(PATCH, 422, "validation_error", {
      fields: [{ path: "opened_on", reason }],
    });
    await open(page, EDIT);
    await opened(page).fill("2026-12-01");
    await save(page).click();
    await expect(opened(page)).toBeFocused();
    await expect(opened(page)).toHaveAccessibleDescription(
      `${reasonText(reason)} ${text("account_form.opened_hint")}`,
    );
    await checkScreen(page, { refused: 422 });
  });

test("another provider is refused beside the field", async ({
  page,
  api,
  person,
}) => {
  ledgerWith(api, person, ACCOUNT.pension, { institution_id: null });
  api.for(person.subject).refuses(PATCH, 422, "validation_error", {
    fields: [
      { path: "institution_id", reason: "institution_change_forbidden" },
    ],
  });
  await open(page, formOf(ACCOUNT.pension, "edit"));
  await provider(page).selectOption(BANK_A);
  await save(page).click();
  await expect(provider(page)).toHaveAccessibleDescription(
    reasonText("institution_change_forbidden"),
  );
});

test("an opening day that is stated can't be emptied", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, formOf(ACCOUNT.deposit, "edit"));
  await expect(opened(page)).toHaveValue("2026-10-02");
  await opened(page).fill("");
  await save(page).click();
  await expect(opened(page)).toHaveAccessibleDescription(
    `${reasonText("missing")} ${text("account_form.opened_kept")}`,
  );
  expect(bodies(api, person, PATCH)).toEqual([]);
});

for (const isThere of [true, false]) {
  test(`the answer to a change of an account is lost, and it was ${isThere ? "saved" : "not saved"}`, async ({
    page,
    api,
    person,
  }) => {
    const mine = ledger(api, person);
    await open(page, EDIT);
    await label(page).fill("Current GEL");
    api.closeAfterRequest(PATCH);
    if (isThere) changes(mine, ACCOUNT.current, { label: "Current GEL" });
    await save(page).click();

    await expect(current(page)).toContainText(
      text("account_form.named", { label: "Current GEL" }),
    );
    await expect(current(page)).toContainText(
      text(isThere ? "form.is_there" : "form.not_there"),
    );
    await expect(goBack(page)).toHaveCount(isThere ? 1 : 0);
    await checkScreen(page, { refused: 502 });
    if (isThere) await goBack(page).click();
    else await save(page).click();
    await expect(page).toHaveURL(pageOfAccount(ACCOUNT.current));
    expect(bodies(api, person, PATCH)).toEqual(
      Array(isThere ? 1 : 2).fill({ label: "Current GEL" }),
    );
  });
}

test("after a restore, an untouched field shows what is there", async ({
  page,
  api,
  person,
}) => {
  const mine = ledger(api, person);
  await open(page, formOf(ACCOUNT.deposit, "edit"));
  await label(page).fill("Deposit 42");
  changes(mine, ACCOUNT.deposit, { opened_on: day("2026-09-01") });
  await page.reload();
  await untilHydrated(page);
  await expect(opened(page)).toHaveValue("2026-09-01");
  await opened(page).fill("2026-10-02");
  await save(page).click();
  await expect(page).toHaveURL(pageOfAccount(ACCOUNT.deposit));
  expect(bodies(api, person, PATCH)).toEqual([
    { label: "Deposit 42", opened_on: "2026-10-02" },
  ]);
});

test("after a lost answer, an untouched field shows what is there", async ({
  page,
  api,
  person,
}) => {
  const mine = ledger(api, person);
  await open(page, formOf(ACCOUNT.deposit, "edit"));
  await label(page).fill("Deposit 42");
  api.closeAfterRequest(PATCH);
  changes(mine, ACCOUNT.deposit, { opened_on: day("2026-09-01") });
  await save(page).click();
  await expect(current(page)).toContainText(text("form.not_there"));
  await expect(opened(page)).toHaveValue("2026-09-01");
  await opened(page).fill("2026-10-02");
  await save(page).click();
  await expect(page).toHaveURL(pageOfAccount(ACCOUNT.deposit));
  expect(bodies(api, person, PATCH)).toEqual([
    { label: "Deposit 42" },
    { label: "Deposit 42", opened_on: "2026-10-02" },
  ]);
});

test("an account is closed on a day, after it is said what that means", async ({
  page,
  api,
  person,
}) => {
  const mine = ledger(api, person);
  await open(page, pageOfAccount(ACCOUNT.current));
  await expect(link(page, text("account.correct_closing"))).toHaveCount(0);
  await link(page, text("account.close")).click();
  await expect(page).toHaveURL(CLOSE);
  await expect(heading(page)).toHaveText(text("account_form.title_close"));
  await expect(main(page)).toContainText("Bank A, Current");
  await expect(main(page)).toContainText(text("account_form.closing_means"));
  await expect(main(page)).toContainText(text("account_form.closing_final"));
  // The day that is shown, as every form starts with it.
  await expect(closing(page)).toHaveValue("2026-10-31");
  await checkScreen(page);
  await closing(page).fill("2026-11-15");
  await close(page).click();

  await expect(page).toHaveURL(pageOfAccount(ACCOUNT.current));
  await expect(link(page, text("account.correct_closing"))).toBeVisible();
  await expect(link(page, text("account.close"))).toHaveCount(0);
  expect(bodies(api, person, PATCH)).toEqual([{ closed_on: "2026-11-15" }]);
  expect(mine.accounts.find((it) => it.id === ACCOUNT.current)?.closed_on).toBe(
    "2026-11-15",
  );
});

test("the closing day of a closed account is corrected, and can't be removed", async ({
  page,
  api,
  person,
}) => {
  ledgerWith(api, person, ACCOUNT.current, { closed_on: day("2026-10-15") });
  await open(page, pageOfAccount(ACCOUNT.current));
  await link(page, text("account.correct_closing")).click();
  await expect(page).toHaveURL(CLOSE);
  await expect(heading(page)).toHaveText(text("account_form.title_correct"));
  await expect(closing(page)).toHaveValue("2026-10-15");
  await checkScreen(page);

  await closing(page).fill("");
  await save(page).click();
  await expect(closing(page)).toHaveAccessibleDescription(
    `${reasonText("missing")} ${text("account_form.closing_hint")}`,
  );
  await closing(page).fill("2026-10-15");
  await save(page).click();
  await expect(page).toHaveURL(pageOfAccount(ACCOUNT.current));
  expect(bodies(api, person, PATCH)).toEqual([]);

  await open(page, CLOSE);
  await closing(page).fill("2026-10-20");
  await save(page).click();
  await expect(page).toHaveURL(pageOfAccount(ACCOUNT.current));
  expect(bodies(api, person, PATCH)).toEqual([{ closed_on: "2026-10-20" }]);
});

for (const reason of [
  "legs_after_closing",
  "snapshots_after_closing",
  "closed_before_opened",
] as const)
  test(`${reason} stands beside the closing day`, async ({
    page,
    api,
    person,
  }) => {
    ledger(api, person);
    api.for(person.subject).refuses(PATCH, 422, "validation_error", {
      fields: [{ path: "closed_on", reason }],
    });
    await open(page, CLOSE);
    await close(page).click();
    await expect(closing(page)).toBeFocused();
    await expect(closing(page)).toHaveAccessibleDescription(
      `${reasonText(reason)} ${text("account_form.closing_hint")}`,
    );
    await checkScreen(page, { refused: 422 });
  });

test("a closed account stays, on a day before its closing and after", async ({
  page,
  api,
  person,
}) => {
  const mine = ledgerWith(api, person, ACCOUNT.current, {
    closed_on: day("2026-11-15"),
    status: "open",
  });
  // The ledger says for each day whether the account is open on it.
  api.for(person.subject).answers(ONE, ({ query }) => {
    const closed = mine.accounts.find((it) => it.id === ACCOUNT.current);
    if (closed === undefined) throw new Refusal(404, "not_found");
    return {
      ...closed,
      status: query.as_of === "2026-10-31" ? "open" : "closed",
    };
  });
  const written = (number: number, month: "month.october" | "month.november") =>
    text("date.day", { day: number, month: text(month), year: 2026 });

  await open(page, pageOfAccount(ACCOUNT.current));
  await expect(main(page)).toContainText(
    text("account.open_until", {
      day: written(31, "month.october"),
      closed: written(15, "month.november"),
    }),
  );
  await open(page, `/accounts/${ACCOUNT.current}?on=2026-11-30`);
  await expect(main(page)).toContainText(
    text("account.closed_since", { closed: written(15, "month.november") }),
  );
  await expect(
    main(page).getByRole("heading", { name: text("operations.title") }),
  ).toBeVisible();
  await open(page, LIST);
  await expect(link(page, "Current")).toBeVisible();
  await expect(main(page)).toContainText(
    text("accounts.closing", { day: written(15, "month.november") }),
  );
});

for (const isThere of [true, false]) {
  test(`the answer to a closing is lost, and it was ${isThere ? "saved" : "not saved"}`, async ({
    page,
    api,
    person,
  }) => {
    const mine = ledger(api, person);
    await open(page, CLOSE);
    api.closeAfterRequest(PATCH);
    if (isThere)
      changes(mine, ACCOUNT.current, { closed_on: day("2026-10-31") });
    await close(page).click();

    await expect(current(page)).toContainText(
      text(isThere ? "form.is_there" : "form.not_there"),
    );
    await expect(goBack(page)).toHaveCount(isThere ? 1 : 0);
    expect(bodies(api, person, PATCH)).toHaveLength(1);
    await checkScreen(page, { refused: 502 });
    if (isThere) await goBack(page).click();
    else await button(page, text("account_form.close_button")).click();
    await expect(page).toHaveURL(pageOfAccount(ACCOUNT.current));
    expect(bodies(api, person, PATCH)).toEqual(
      Array(isThere ? 1 : 2).fill({ closed_on: "2026-10-31" }),
    );
  });
}

const CHANGES_OF_AN_ACCOUNT = [
  {
    what: "a change",
    path: EDIT,
    from: "account.edit",
    enter: (page: Page) => label(page).fill("Current GEL"),
    submit: save,
    typed: (page: Page) => expect(label(page)).toHaveValue("Current GEL"),
    sent: { label: "Current GEL" },
  },
  {
    what: "a closing",
    path: CLOSE,
    from: "account.close",
    // The day that the form starts with is what is sent.
    enter: () => Promise.resolve(),
    submit: close,
    typed: (page: Page) => expect(closing(page)).toHaveValue("2026-10-31"),
    sent: { closed_on: "2026-10-31" },
  },
] as const;

for (const {
  what,
  path,
  from,
  enter,
  submit,
  typed,
  sent,
} of CHANGES_OF_AN_ACCOUNT) {
  test(`a double click sends ${what} once, and a reload and the back button nothing`, async ({
    page,
    api,
    person,
  }) => {
    ledger(api, person);
    await open(page, pageOfAccount(ACCOUNT.current));
    await link(page, text(from)).click();
    await enter(page);
    await submit(page).dblclick();
    await expect(page).toHaveURL(pageOfAccount(ACCOUNT.current));
    await page.reload();
    await untilHydrated(page);
    await page.goBack();
    await expect(heading(page)).toHaveText(/^Current/);
    expect(bodies(api, person, PATCH)).toEqual([sent]);
  });

  test(`the page is reloaded while ${what} is under way, and nothing is sent by itself`, async ({
    page,
    api,
    person,
  }) => {
    ledger(api, person);
    await open(page, path);
    await enter(page);
    const lost = api.hangAfterRequest(PATCH);
    await submit(page).click();
    await lost.reached;
    await page.reload();
    await untilHydrated(page);
    await expect(current(page)).toContainText(text("form.not_there"));
    await typed(page);
    expect(bodies(api, person, PATCH)).toHaveLength(1);
  });

  test(`if the session is gone when ${what} is sent, it is shown and not sent`, async ({
    page,
    context,
    api,
    person,
  }) => {
    ledger(api, person);
    await open(page, path);
    await enter(page);
    await context.clearCookies({ name: "portled_ui_session" });
    await submit(page).click();
    await expect(current(page)).toContainText(text("form.not_there"));
    await typed(page);
    expect(bodies(api, person, PATCH)).toEqual([]);
  });

  test(`if the ledger can't be reached, ${what} isn't saved`, async ({
    page,
    api,
    person,
  }) => {
    ledger(api, person);
    await open(page, path);
    await enter(page);
    await api.refuseConnections();
    await submit(page).click();
    await expect(page.getByRole("alert")).toHaveText(text("form.unreachable"));
    await api.acceptConnections();
    await submit(page).click();
    await expect(page).toHaveURL(pageOfAccount(ACCOUNT.current));
  });

  test(`a refusal of ${what} without a field on the screen goes to the top`, async ({
    page,
    api,
    person,
  }) => {
    ledger(api, person);
    api.for(person.subject).refuses(PATCH, 422, "validation_error", {
      fields: [{ path: "somewhere.else", reason: "missing" }],
    });
    await open(page, path);
    await enter(page);
    await submit(page).click();
    await expect(page.getByRole("alert")).toContainText(
      text("form.labelled", {
        label: text("form.other_path"),
        reason: reasonText("missing"),
      }),
    );
    await typed(page);
  });
}

for (const { status, reason, title } of [
  { status: 403, reason: "access_denied", title: text("access.none") },
  { status: 404, reason: "not_found", title: text("error.not_found") },
] as const) {
  test(`a ${status} for a change of an account is a page, and the text stays`, async ({
    page,
    api,
    person,
  }) => {
    ledger(api, person);
    api.for(person.subject).refuses(PATCH, status, reason);
    await open(page, EDIT);
    await label(page).fill("Current GEL");
    await save(page).click();
    await expect(heading(page)).toHaveText(title);

    ledger(api, person);
    await open(page, EDIT);
    await expect(label(page)).toHaveValue("Current GEL");
    await expect(current(page)).toHaveCount(0);
    await expect(save(page)).toBeEnabled();
  });

  test(`a ${status} for a closing is a page, and the day stays without its mark`, async ({
    page,
    api,
    person,
  }) => {
    ledger(api, person);
    api.for(person.subject).refuses(PATCH, status, reason);
    await open(page, CLOSE);
    await closing(page).fill("2026-11-15");
    await close(page).click();
    await expect(heading(page)).toHaveText(title);

    ledger(api, person);
    await open(page, CLOSE);
    await expect(closing(page)).toHaveValue("2026-11-15");
    await expect(current(page)).toHaveCount(0);
    await expect(close(page)).toBeEnabled();
  });
}

test("an address that names no account of this person is no page", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  for (const path of [
    "/accounts/1/edit",
    `/accounts/${id(99)}/edit`,
    "/accounts/1/close",
    `/accounts/${id(99)}/close`,
  ]) {
    const response = await open(page, path);
    expect(response?.status()).toBe(404);
    await expect(heading(page)).toHaveText(text("error.not_found"));
  }
});

test("a long label and institution, also from right to left, wrap", async ({
  page,
  api,
  person,
}) => {
  const long = `שלום ${"Example_".repeat(20)}`;
  const mine = portfolio();
  changes(mine, ACCOUNT.current, { label: long });
  mine.institutions = mine.institutions.map((it) =>
    it.id === BANK_A ? { ...it, name: long } : it,
  );
  ledger(api, person, mine);
  await open(page, EDIT);
  await expect(label(page)).toHaveValue(long);
  await checkScreen(page);
  await open(page, CLOSE);
  await checkScreen(page);
  await open(page, NEW);
  await fill(page);
  await checkScreen(page);
});
