// Updating all rates and prices at once: one draft, one request for each row, one after the other, and no row recorded
// twice.

import { expect, type Page } from "@playwright/test";

import type { QuoteRequest } from "../../app/contract/api";
import { DRAFT_PREFIX } from "../../app/forms/drafts";
import type { Values, Version } from "../../app/forms/values";
import { reasonText } from "../../app/text/codes";
import { text } from "../../app/text/text";
import {
  ACCOUNT,
  ASSET,
  held,
  holds,
  nothing,
  type Portfolio,
  portfolio,
  quote,
  recordedQuote,
  totals,
} from "../support/portfolio";
import { Refusal, type StandInApi } from "../support/stand-in-api";
import type { StandInKeycloak } from "../support/stand-in-keycloak";
import { newPerson, type Person } from "../support/visitor";
import { checkScreen, listen, markup, open, untilHydrated } from "./screen";
import { test } from "./test";

const POST = "POST /quotes";
const UPDATE = "/rates/update?on=2026-10-31";
const CHOSEN = "31 Oct 2026";
const SOURCE = "Bank E, website";
const ASSET_OF: Record<string, string> = { CAD: ASSET.cad, USD: ASSET.usd };

const main = (page: Page) => page.getByRole("main");
const button = (page: Page, name: string) =>
  main(page).getByRole("button", { name, exact: true });
const field = (page: Page, name: string) =>
  main(page).getByRole("textbox", { name, exact: true });
const rate = (page: Page, asset: string, currency: string) =>
  field(page, text("rate.worth", { asset, currency }));
const ownSource = (page: Page, asset: string, currency: string) =>
  field(page, text("update.own_source_rate", { asset, currency }));
const source = (page: Page) => field(page, text("rate.source"));
const day = (page: Page) =>
  main(page).getByLabel(text("rate.day"), { exact: true });
const save = (page: Page) => button(page, text("form.save"));
const saveAgain = (page: Page) => button(page, text("form.save_again"));
const lookAgain = (page: Page) => button(page, text("form.look_again"));
const done = (page: Page) => button(page, text("rows.done"));
const row = (page: Page, name: string) =>
  main(page).getByRole("region", { name, exact: true });
const heading = (asset: string, currency: string) =>
  text("update.rate_heading", { asset, currency });
const CAD = heading("CAD", "USD");
const GEL = heading("USD", "GEL");
const RUB = heading("USD", "RUB");

const sentence = (
  asset: string,
  price: string,
  currency: string,
  on = CHOSEN,
) => text("rate.sentence", { asset, price, currency, day: on });

/** The row says that it is saved, with what was saved, and has no field any more. */
async function isSaved(page: Page, name: string, saved: string): Promise<void> {
  await expect(
    row(page, name)
      .getByRole("status")
      .getByText(text("form.saved"), { exact: true }),
  ).toBeVisible();
  await expect(row(page, name)).toContainText(saved);
  await expect(row(page, name).getByRole("textbox")).toHaveCount(0);
}

const BODY = {
  quoted_on: "2026-10-31",
  source: SOURCE,
};
const CAD_BODY = {
  ...BODY,
  currency: "CAD",
  quote_currency: "USD",
  price: "0.72",
};
const GEL_BODY = {
  ...BODY,
  currency: "USD",
  quote_currency: "GEL",
  price: "2.75",
};
const RUB_BODY = {
  ...BODY,
  currency: "USD",
  quote_currency: "RUB",
  price: "91",
};

/** What the ledger holds once it has recorded a quote. The numbers are written down, not worked out. */
function record(
  mine: Portfolio,
  sent: {
    asset_id?: string | null;
    currency?: string | null;
    quote_currency: string;
    price: string;
    quoted_on: string;
    source: string;
  },
) {
  const { price, quote_currency: into, quoted_on, source } = sent;
  const asset = sent.asset_id ?? ASSET_OF[sent.currency ?? ""] ?? "";
  const made = recordedQuote(asset, into, price, quoted_on, source);
  mine.recordedQuotes.push(made);
  mine.quotes = [
    ...mine.quotes.filter(
      (it) => it.asset_id !== asset || it.quote_currency !== into,
    ),
    quote(asset, into, price, quoted_on, source),
  ];
  if (asset === ASSET.cad) {
    mine.holdings = mine.holdings.map((it) =>
      it.asset_id === ASSET.cad
        ? held(ACCOUNT.canada, ASSET.cad, "3400", "2448.00")
        : it,
    );
    mine.totals = totals("22307.07", "17692.26");
  }
  return made;
}

/**
 * The made-up portfolio, in which the Canadian rate is missing. What is recorded is in use from then on. A price of "0",
 * "403", "404" or "503" is refused.
 */
function ledger(
  api: StandInApi,
  person: Person,
  more: Partial<Portfolio> = {},
): Portfolio {
  const mine = { ...portfolio(), ...more };
  holds(api, person, mine);
  api.for(person.subject).answers(POST, ({ body }) => {
    // The stand-in has held it against the contract.
    const sent = body as QuoteRequest;
    if (sent.price === "0")
      throw new Refusal(422, "validation_error", {
        fields: [{ path: "price", reason: "not_positive" }],
      });
    if (sent.price === "403") throw new Refusal(403, "access_denied");
    if (sent.price === "404") throw new Refusal(404, "not_found");
    if (sent.price === "503")
      throw new Refusal(503, "identity_provider_unavailable");
    return record(mine, sent);
  });
  return mine;
}

/** The bodies of the quotes that the ledger was sent. */
const sentBy = (api: StandInApi, { subject }: Person) =>
  api
    .requests(subject)
    .filter(({ call }) => call === POST)
    .map(({ body }) => body);

interface Stored {
  values: Values;
  marked: Version[];
  saved?: Version[];
}
/** The drafts in this tab, by their key. */
const draftsIn = (page: Page): Promise<Record<string, Stored>> =>
  page.evaluate(
    (prefix) =>
      Object.fromEntries(
        Object.entries(sessionStorage)
          .filter(([key]) => key.startsWith(prefix))
          .map(([key, written]) => [
            key,
            JSON.parse(written as string) as Stored,
          ]),
      ),
    DRAFT_PREFIX,
  );
const draftOf = async (page: Page, { id }: Person) =>
  (await draftsIn(page))[`${DRAFT_PREFIX}${id}:/rates/update`];
/** What the marks and the saved rows are about, by the priced and the quote currency. */
const pairs = (versions: readonly Version[] = []) =>
  versions.map(
    ({ values }) =>
      `${values.currency ?? ""} ${values.quote_currency ?? ""} ${values.price ?? ""}`,
  );

/** The source and the three rates of the made-up portfolio. */
async function typeRates(
  page: Page,
  { cad = "0.72", gel = "2.75", rub = "91" } = {},
): Promise<void> {
  await source(page).fill(SOURCE);
  await rate(page, "CAD", "USD").fill(cad);
  await rate(page, "USD", "GEL").fill(gel);
  await rate(page, "USD", "RUB").fill(rub);
}

test("three rates of which the second is refused: it is corrected, and only that one is sent again", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, "/rates?on=2026-10-31");
  await page
    .getByRole("link", { name: text("update.all"), exact: true })
    .click();
  await expect(page).toHaveURL(UPDATE);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    text("update.title"),
  );
  await expect(page).toHaveTitle(
    text("page.title", { page: text("update.title") }),
  );

  // Each quote in use and the missing one, by name, in the direction in which it is in use.
  await expect(main(page).getByRole("heading", { level: 2 })).toHaveText([
    CAD,
    "Ether",
    "Example Co",
    GEL,
    RUB,
    text("update.total", { day: CHOSEN }),
  ]);
  await expect(row(page, GEL)).toContainText(
    text("update.last", {
      asset: "USD",
      price: "2.70",
      currency: "GEL",
      day: CHOSEN,
    }),
  );
  await expect(row(page, "Ether")).toContainText(
    text("update.last", {
      asset: "Ether",
      price: "3,000.00",
      currency: "USD",
      day: "12 Sep 2026",
    }),
  );
  await expect(row(page, CAD)).toContainText(
    text("update.none", { day: CHOSEN }),
  );
  // Never in the field, so that nothing is saved that wasn't looked up.
  for (const amount of await main(page).locator("input[name='price']").all()) {
    await expect(amount).toHaveValue("");
    await expect(amount).not.toHaveAttribute("placeholder");
  }
  await expect(day(page)).toHaveValue("2026-10-31");
  await checkScreen(page);

  await typeRates(page, { gel: "0" });
  await save(page).click();

  await isSaved(page, CAD, sentence("CAD", "0.72", "USD"));
  await isSaved(page, RUB, sentence("USD", "91.00", "RUB"));
  const refused = rate(page, "USD", "GEL");
  await expect(refused).toHaveAttribute("aria-invalid", "true");
  await expect(refused).toHaveAccessibleDescription(reasonText("not_positive"));
  await expect(refused).toBeFocused();
  await expect(refused).toHaveValue("0");
  await expect(row(page, GEL).getByRole("alert")).toContainText(
    reasonText("validation_error"),
  );
  expect(sentBy(api, person)).toEqual([
    CAD_BODY,
    { ...GEL_BODY, price: "0" },
    RUB_BODY,
  ]);
  expect(await draftOf(page, person)).toMatchObject({ marked: [] });
  expect(pairs((await draftOf(page, person))?.saved)).toEqual([
    "CAD USD 0.72",
    "USD RUB 91",
  ]);
  // The total is the ledger's, asked again after the run.
  await expect(row(page, text("update.total", { day: CHOSEN }))).toContainText(
    text("assets.total", { amount: "22,307.07", currency: "USD" }),
  );
  await checkScreen(page, { refused: 422 });

  await refused.fill("2.75");
  await expect(refused).not.toHaveAttribute("aria-invalid");
  await save(page).click();

  await isSaved(page, GEL, sentence("USD", "2.75", "GEL"));
  expect(sentBy(api, person)).toEqual([
    CAD_BODY,
    { ...GEL_BODY, price: "0" },
    RUB_BODY,
    GEL_BODY,
  ]);
  await checkScreen(page, { refused: 422 });

  await done(page).click();
  await expect(page).toHaveURL("/rates?on=2026-10-31");
  expect(await draftsIn(page)).toEqual({});
  // Next month begins with empty rows.
  await page
    .getByRole("link", { name: text("update.all"), exact: true })
    .click();
  await expect(rate(page, "CAD", "USD")).toHaveValue("");
  await expect(source(page)).toHaveValue("");
  await expect(
    main(page).getByText(text("form.saved"), { exact: true }),
  ).toHaveCount(0);
});

test("an empty row isn't sent, and with every row empty nothing is", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, UPDATE);
  await save(page).click();
  await expect(main(page).getByRole("alert").first()).toHaveText(
    text("rows.nothing"),
  );
  // A source alone says nothing to record.
  await source(page).fill(SOURCE);
  await ownSource(page, "USD", "GEL").fill("Bank C");
  await save(page).click();
  await expect(main(page).getByRole("alert").first()).toHaveText(
    text("rows.nothing"),
  );
  expect(sentBy(api, person)).toEqual([]);

  await rate(page, "USD", "RUB").fill("91");
  await save(page).press("Enter");
  await isSaved(page, RUB, sentence("USD", "91.00", "RUB"));
  expect(sentBy(api, person)).toEqual([RUB_BODY]);
  await expect(ownSource(page, "USD", "GEL")).toHaveValue("Bank C");
});

test("a row's own source replaces the common one for that row alone", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, UPDATE);
  await day(page).fill("2026-10-30");
  await rate(page, "CAD", "USD").fill("0.72");
  await rate(page, "USD", "RUB").fill("91");
  await ownSource(page, "CAD", "USD").fill("Bank C");
  // The row without one needs the common one, and nothing is sent without it.
  await save(page).click();
  await expect(source(page)).toHaveAccessibleDescription(
    new RegExp(`^${reasonText("missing")}`),
  );
  await expect(source(page)).toBeFocused();
  await expect(ownSource(page, "CAD", "USD")).not.toHaveAttribute(
    "aria-invalid",
  );
  expect(sentBy(api, person)).toEqual([]);

  await source(page).fill(SOURCE);
  await save(page).click();
  await isSaved(page, RUB, sentence("USD", "91.00", "RUB", "30 Oct 2026"));
  expect(sentBy(api, person)).toEqual([
    { ...CAD_BODY, quoted_on: "2026-10-30", source: "Bank C" },
    { ...RUB_BODY, quoted_on: "2026-10-30" },
  ]);
});

test("what can't be read sends nothing, and stands beside its field", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, UPDATE);
  await typeRates(page, { rub: "1,300" });
  await day(page).fill("");
  await save(page).click();

  await expect(rate(page, "USD", "RUB")).toHaveAccessibleDescription(
    text("typed.comma_without_point"),
  );
  await expect(day(page)).toHaveAccessibleDescription(reasonText("missing"));
  await expect(rate(page, "CAD", "USD")).not.toHaveAttribute("aria-invalid");
  expect(sentBy(api, person)).toEqual([]);
  expect(await draftOf(page, person)).toMatchObject({ marked: [] });
  await checkScreen(page);
});

test("a missing price stands beside the rates, and its currency is chosen", async ({
  page,
  api,
  person,
}) => {
  const all = portfolio();
  const ether = held(ACCOUNT.wallet, ASSET.ether, "0.995", null);
  ledger(api, person, {
    holdings: all.holdings.map((it) =>
      it.asset_id === ASSET.ether
        ? { ...ether, reason: "missing_price" as const }
        : it,
    ),
    quotes: all.quotes.filter((it) => it.asset_id !== ASSET.ether),
  });
  await open(page, UPDATE);
  const price = field(page, text("rate.worth_price", { asset: "Ether" }));
  const currency = main(page).getByRole("combobox", {
    name: text("update.currency_of", { asset: "Ether" }),
  });
  await expect(currency).toHaveValue("");
  await source(page).fill(SOURCE);
  await rate(page, "CAD", "USD").fill("0.72");
  await price.fill("3000");
  await checkScreen(page);
  await save(page).click();
  await expect(currency).toHaveAccessibleDescription(reasonText("missing"));
  await expect(currency).toBeFocused();
  expect(sentBy(api, person)).toEqual([]);

  await currency.selectOption("USD");
  await save(page).click();
  await isSaved(page, CAD, sentence("CAD", "0.72", "USD"));
  await isSaved(page, "Ether", sentence("Ether", "3,000.00", "USD"));
  expect(sentBy(api, person)).toEqual([
    CAD_BODY,
    { ...BODY, asset_id: ASSET.ether, quote_currency: "USD", price: "3000" },
  ]);
  // It is in use now, and is still the one row.
  await page.reload();
  await untilHydrated(page);
  await expect(row(page, "Ether")).toHaveCount(1);
  await isSaved(page, "Ether", sentence("Ether", "3,000.00", "USD"));
});

test("a price that was typed for a currency isn't taken in another one", async ({
  page,
  api,
  person,
}) => {
  const all = portfolio();
  const ether = held(ACCOUNT.wallet, ASSET.ether, "0.995", null);
  const mine = ledger(api, person, {
    holdings: [{ ...ether, reason: "missing_price" }],
    quotes: [],
  });
  await open(page, UPDATE);
  await field(page, text("rate.worth_price", { asset: "Ether" })).fill("3000");
  await main(page)
    .getByRole("combobox", {
      name: text("update.currency_of", { asset: "Ether" }),
    })
    .selectOption("USD");
  // Somebody has recorded one in another currency meanwhile.
  mine.quotes = [quote(ASSET.ether, "RUB", "270000", "2026-10-30")];
  mine.holdings = all.holdings;
  await page.reload();
  await untilHydrated(page);

  await expect(rate(page, "Ether", "RUB")).toHaveValue("");
});

for (const { fate, isThere } of [
  { fate: "saved", isThere: true },
  { fate: "not saved", isThere: false },
])
  test(`the answer for a row is lost, and its rate was ${fate}`, async ({
    page,
    api,
    person,
  }) => {
    const mine = ledger(api, person);
    await open(page, UPDATE);
    await source(page).fill(SOURCE);
    await rate(page, "CAD", "USD").fill("0.72");
    await rate(page, "USD", "RUB").fill("91");
    api.closeAfterRequest(POST);
    if (isThere)
      mine.recordedQuotes.push(
        recordedQuote(ASSET.cad, "USD", "0.72", "2026-10-31", SOURCE),
      );
    await save(page).click();

    // A row that isn't known doesn't stop the ones after it.
    await isSaved(page, RUB, sentence("USD", "91.00", "RUB"));
    const lost = row(page, CAD);
    await expect(lost.getByRole("alert")).toContainText(text("form.unknown"));
    const current = lost.getByRole("group");
    await expect(current).toContainText(sentence("CAD", "0.72", "USD"));
    await expect(current).toContainText(
      text(isThere ? "form.is_there" : "form.not_there"),
    );
    await expect(lookAgain(page)).toBeVisible();
    await expect(saveAgain(page)).toHaveCount(isThere ? 1 : 0);
    await expect(rate(page, "CAD", "USD")).toBeEditable();
    // Nothing is sent by itself.
    expect(sentBy(api, person)).toEqual([CAD_BODY, RUB_BODY]);
    await checkScreen(page, { refused: 502 });

    await save(page).click();
    if (isThere) {
      await expect(main(page).getByRole("alert").first()).toHaveText(
        text("rows.nothing"),
      );
      await rate(page, "CAD", "USD").press("Enter");
      expect(sentBy(api, person)).toHaveLength(2);
      // Another number is another quote, which Save takes.
      await rate(page, "CAD", "USD").fill("0.73");
      await expect(saveAgain(page)).toHaveCount(0);
      await rate(page, "CAD", "USD").fill("0.72");
      await saveAgain(page).dblclick();
    }
    await isSaved(page, CAD, sentence("CAD", "0.72", "USD"));
    expect(sentBy(api, person)).toEqual([CAD_BODY, RUB_BODY, CAD_BODY]);
    expect(await draftOf(page, person)).toMatchObject({ marked: [] });
    await expect(lookAgain(page)).toHaveCount(0);
  });

test("after a lost answer, a rate that is only written another way isn't recorded again", async ({
  page,
  api,
  person,
}) => {
  const mine = ledger(api, person);
  await open(page, UPDATE);
  await source(page).fill(SOURCE);
  await rate(page, "CAD", "USD").fill("0.72");
  api.closeAfterRequest(POST);
  record(mine, CAD_BODY);
  await save(page).click();
  await expect(saveAgain(page)).toHaveCount(1);

  for (const written of ["0.720", "00.72", " 0.7200 "]) {
    await rate(page, "CAD", "USD").fill(written);
    await expect(saveAgain(page)).toHaveCount(1);
    await rate(page, "CAD", "USD").press("Enter");
    await expect(main(page).getByRole("alert").first()).toHaveText(
      text("rows.nothing"),
    );
  }
  expect(sentBy(api, person)).toEqual([CAD_BODY]);

  // Another number is another quote.
  await rate(page, "CAD", "USD").fill("0.73");
  await expect(saveAgain(page)).toHaveCount(0);
  await rate(page, "CAD", "USD").press("Enter");
  await isSaved(page, CAD, sentence("CAD", "0.73", "USD"));
  expect(sentBy(api, person)).toEqual([
    CAD_BODY,
    { ...CAD_BODY, price: "0.73" },
  ]);
});

for (const { then, rub, total, isOld } of [
  { then: "no other row", rub: "", total: "22,307.07", isOld: false },
  // The run stops there, and the page isn't asked for its data again.
  {
    then: "a row that stops the run",
    rub: "503",
    total: "19,859.07",
    isOld: true,
  },
])
  test(`a lost answer whose rate was saved, then ${then}: the total is read anew or said to be old`, async ({
    page,
    api,
    person,
  }) => {
    const mine = ledger(api, person);
    await open(page, UPDATE);
    const totalled = row(page, text("update.total", { day: CHOSEN }));
    await expect(totalled).toContainText("19,859.07");
    await source(page).fill(SOURCE);
    await rate(page, "CAD", "USD").fill("0.72");
    await rate(page, "USD", "RUB").fill(rub);
    api.closeAfterRequest(POST);
    record(mine, CAD_BODY);
    await save(page).click();

    await expect(row(page, CAD).getByRole("group")).toContainText(
      text("form.is_there"),
    );
    if (rub !== "")
      await expect(row(page, RUB).getByRole("alert")).toContainText(
        reasonText("identity_provider_unavailable"),
      );
    await expect(totalled).toContainText(total);
    await expect(
      main(page).getByText(text("rows.read_before"), { exact: true }),
    ).toHaveCount(isOld ? 1 : 0);
    expect(sentBy(api, person)).toHaveLength(rub === "" ? 1 : 2);
  });

for (const { common, change, on, changed } of [
  {
    common: "source",
    change: (page: Page) => source(page).fill("Bank C"),
    on: CHOSEN,
    changed: { source: "Bank C" },
  },
  {
    common: "day",
    change: (page: Page) => day(page).fill("2026-10-30"),
    on: "30 Oct 2026",
    changed: { quoted_on: "2026-10-30" },
  },
])
  test(`a change of the common ${common} doesn't make Save record again what the ledger has`, async ({
    page,
    api,
    person,
  }) => {
    const mine = ledger(api, person);
    await open(page, UPDATE);
    await source(page).fill(SOURCE);
    await rate(page, "CAD", "USD").fill("0.72");
    api.closeAfterRequest(POST);
    record(mine, CAD_BODY);
    await save(page).click();
    await expect(row(page, CAD).getByRole("group")).toContainText(
      text("form.is_there"),
    );

    // For the sake of another row.
    await change(page);
    await expect(saveAgain(page)).toBeVisible();
    await rate(page, "USD", "RUB").fill("91");
    await save(page).click();
    await isSaved(page, RUB, sentence("USD", "91.00", "RUB", on));
    expect(sentBy(api, person)).toEqual([
      CAD_BODY,
      { ...RUB_BODY, ...changed },
    ]);

    // What belongs to the row brings it back.
    await ownSource(page, "CAD", "USD").fill("Bank D");
    await expect(saveAgain(page)).toHaveCount(0);
    await ownSource(page, "CAD", "USD").fill("");
    await saveAgain(page).click();
    await isSaved(page, CAD, sentence("CAD", "0.72", "USD", on));
    expect(sentBy(api, person)).toEqual([
      CAD_BODY,
      { ...RUB_BODY, ...changed },
      { ...CAD_BODY, ...changed },
    ]);
  });

test("if the look-up of a row fails, only another look is offered for it", async ({
  page,
  api,
  person,
}) => {
  const mine = ledger(api, person);
  api.for(person.subject).sends("GET /quotes", 500, "{}");
  await open(page, UPDATE);
  await source(page).fill(SOURCE);
  await rate(page, "CAD", "USD").fill("0.72");
  api.closeAfterRequest(POST);
  await save(page).click();

  const lost = row(page, CAD);
  await expect(lost.getByRole("alert")).toContainText(text("form.not_asked"));
  await expect(lost.getByRole("button")).toHaveText([text("form.look_again")]);
  await expect(rate(page, "CAD", "USD")).not.toBeEditable();
  await expect(done(page)).toBeDisabled();
  await checkScreen(page, { refused: 502 });
  // The other rows go on, and Save leaves this one out.
  await rate(page, "USD", "RUB").fill("91");
  await save(page).click();
  await isSaved(page, RUB, sentence("USD", "91.00", "RUB"));
  expect(sentBy(api, person)).toEqual([CAD_BODY, RUB_BODY]);

  holds(api, person, mine);
  await lookAgain(page).click();
  await expect(lost.getByRole("group")).toContainText(text("form.not_there"));
  await expect(done(page)).toBeEnabled();
  await expect(rate(page, "CAD", "USD")).toBeEditable();
});

test("after a second lost answer, a row that couldn't be looked up isn't saved again", async ({
  page,
  api,
  person,
}) => {
  const mine = ledger(api, person);
  await open(page, UPDATE);
  await source(page).fill(SOURCE);
  await rate(page, "CAD", "USD").fill("0.72");
  api.closeAfterRequest(POST);
  record(mine, CAD_BODY);
  await save(page).click();
  const lost = row(page, CAD);
  await expect(lost.getByRole("group")).toContainText(text("form.is_there"));

  api.for(person.subject).sends("GET /quotes", 500, "{}");
  api.closeAfterRequest(POST);
  await saveAgain(page).click();
  await expect(lost.getByRole("alert")).toContainText(text("form.not_asked"));
  // The first version is in the ledger, and nobody has looked up the second.
  await expect(saveAgain(page)).toBeDisabled();
  await expect(lookAgain(page)).toBeEnabled();
  await expect(rate(page, "CAD", "USD")).not.toBeEditable();
  expect(pairs((await draftOf(page, person))?.marked)).toHaveLength(2);
  expect(sentBy(api, person)).toEqual([CAD_BODY, CAD_BODY]);

  holds(api, person, mine);
  await lookAgain(page).click();
  await expect(saveAgain(page)).toBeEnabled();
  expect(sentBy(api, person)).toHaveLength(2);
  const third = api.holdBody(POST);
  await saveAgain(page).click();
  await third.reached;
  // Not disabled while it saves, or it would lose the focus.
  await expect(saveAgain(page)).toBeFocused();
  third.release();
  await isSaved(page, CAD, sentence("CAD", "0.72", "USD"));
  expect(sentBy(api, person)).toEqual([CAD_BODY, CAD_BODY, CAD_BODY]);
});

test("a double click, and Enter pressed twice, send each row once, one after the other", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, UPDATE);
  await typeRates(page);
  const first = api.holdBody(POST);
  await save(page).dblclick();
  await first.reached;
  await expect(save(page)).toBeFocused();
  await rate(page, "USD", "RUB").press("Enter");
  await rate(page, "USD", "RUB").press("Enter");

  // One request is out, one row is marked, and nothing can be changed or ended.
  expect(sentBy(api, person)).toEqual([CAD_BODY]);
  expect(pairs((await draftOf(page, person))?.marked)).toEqual([
    "CAD USD 0.72",
  ]);
  await expect(row(page, CAD).getByRole("status")).toContainText(
    text("form.saving"),
  );
  await expect(rate(page, "USD", "RUB")).not.toBeEditable();
  await expect(source(page)).not.toBeEditable();
  await expect(done(page)).toBeDisabled();
  const second = api.holdBody(POST);
  first.release();
  await second.reached;
  expect(sentBy(api, person)).toEqual([CAD_BODY, GEL_BODY]);
  expect(pairs((await draftOf(page, person))?.marked)).toEqual([
    "USD GEL 2.75",
  ]);
  second.release();

  await isSaved(page, RUB, sentence("USD", "91.00", "RUB"));
  expect(sentBy(api, person)).toEqual([CAD_BODY, GEL_BODY, RUB_BODY]);
});

test("a reload after some rows are saved sends none of them again", async ({
  page,
  api,
  person,
}) => {
  const mine = ledger(api, person);
  await open(page, UPDATE);
  await typeRates(page, { gel: "" });
  await save(page).click();
  await isSaved(page, RUB, sentence("USD", "91.00", "RUB"));

  // The list may not have them any more.
  mine.quotes = mine.quotes.filter((it) => it.asset_id !== ASSET.cad);
  mine.holdings = mine.holdings.filter((it) => it.asset_id !== ASSET.cad);
  await page.reload();
  await untilHydrated(page);
  await isSaved(page, CAD, sentence("CAD", "0.72", "USD"));
  await isSaved(page, RUB, sentence("USD", "91.00", "RUB"));
  await save(page).click();
  await expect(main(page).getByRole("alert").first()).toHaveText(
    text("rows.nothing"),
  );
  expect(sentBy(api, person)).toEqual([CAD_BODY, RUB_BODY]);
  await checkScreen(page);
});

test("a reload while a row is under way looks that row up, and sends nothing by itself", async ({
  page,
  api,
  person,
}) => {
  const mine = ledger(api, person);
  await open(page, UPDATE);
  await typeRates(page);
  const first = api.holdBody(POST);
  await save(page).click();
  await first.reached;
  const lost = api.hangAfterRequest(POST);
  first.release();
  await lost.reached;
  // Its row may not be in the list any more.
  mine.quotes = mine.quotes.filter((it) => it.quote_currency !== "GEL");
  const look = api.holdBody("GET /quotes");
  await page.reload();
  await untilHydrated(page);
  await look.reached;

  await expect(row(page, GEL).getByRole("status")).toContainText(
    text("form.finding_out"),
  );
  await expect(rate(page, "USD", "GEL")).not.toBeEditable();
  await expect(done(page)).toBeDisabled();
  look.release();
  await expect(row(page, GEL).getByRole("group")).toContainText(
    text("form.not_there"),
  );
  await expect(rate(page, "USD", "GEL")).toHaveValue("2.75");
  await isSaved(page, CAD, sentence("CAD", "0.72", "USD"));
  await expect(rate(page, "USD", "RUB")).toHaveValue("91");
  expect(sentBy(api, person)).toEqual([CAD_BODY, GEL_BODY]);
  expect(pairs((await draftOf(page, person))?.marked)).toEqual([
    "USD GEL 2.75",
  ]);

  await save(page).click();
  await isSaved(page, GEL, sentence("USD", "2.75", "GEL"));
  await isSaved(page, RUB, sentence("USD", "91.00", "RUB"));
  expect(sentBy(api, person)).toEqual([CAD_BODY, GEL_BODY, GEL_BODY, RUB_BODY]);
});

test("the session is gone after the first row: the rest waits, and is there after signing in", async ({
  page,
  context,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, UPDATE);
  await typeRates(page);
  const first = api.holdBody(POST);
  await save(page).click();
  await first.reached;
  await context.clearCookies({ name: "portled_ui_session" });
  first.release();

  await expect(page.getByText(text("form.restored"))).toBeVisible();
  await expect(page).toHaveURL(UPDATE);
  await isSaved(page, CAD, sentence("CAD", "0.72", "USD"));
  await expect(row(page, GEL).getByRole("group")).toContainText(
    text("form.not_there"),
  );
  await expect(rate(page, "USD", "RUB")).toHaveValue("91");
  expect(sentBy(api, person)).toEqual([CAD_BODY]);
  const draft = await draftOf(page, person);
  expect(pairs(draft?.marked)).toEqual(["USD GEL 2.75"]);
  expect(pairs(draft?.saved)).toEqual(["CAD USD 0.72"]);

  await save(page).click();
  await isSaved(page, RUB, sentence("USD", "91.00", "RUB"));
  expect(sentBy(api, person)).toEqual([CAD_BODY, GEL_BODY, RUB_BODY]);
});

for (const { price, title } of [
  { price: "403", title: text("access.none") },
  { price: "404", title: text("error.not_found") },
])
  test(`a ${price} for a row is a page, and the mark of that row alone goes`, async ({
    page,
    api,
    person,
  }) => {
    ledger(api, person);
    await open(page, UPDATE);
    await typeRates(page, { gel: price });
    // The answer for the first is lost, so its mark stays.
    api.closeAfterRequest(POST);
    await save(page).click();

    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    await expect
      .poll(async () => pairs((await draftOf(page, person))?.marked))
      .toEqual(["CAD USD 0.72"]);
    expect(await draftOf(page, person)).toMatchObject({
      values: { source: SOURCE },
    });
    expect(sentBy(api, person)).toHaveLength(2);
  });

test("if the ledger can't be reached, the run stops and the rest waits", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, UPDATE);
  await typeRates(page);
  await api.refuseConnections();
  await save(page).click();

  await expect(row(page, CAD).getByRole("alert")).toHaveText(
    text("form.unreachable"),
  );
  await expect(main(page).getByRole("alert").first()).toHaveText(
    text("rows.stopped"),
  );
  await expect(row(page, GEL).getByRole("alert")).toBeEmpty();
  expect(await draftOf(page, person)).toMatchObject({
    values: { source: SOURCE },
    marked: [],
  });
  await api.acceptConnections();
  await save(page).click();
  await isSaved(page, RUB, sentence("USD", "91.00", "RUB"));
  expect(sentBy(api, person)).toEqual([CAD_BODY, GEL_BODY, RUB_BODY]);
});

test("if the sign-in service can't be asked by the ledger, the run stops at that row", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, UPDATE);
  await typeRates(page, { gel: "503" });
  await save(page).click();

  await expect(row(page, GEL).getByRole("alert")).toContainText(
    reasonText("identity_provider_unavailable"),
  );
  await expect(main(page).getByRole("alert").first()).toHaveText(
    text("rows.stopped"),
  );
  await isSaved(page, CAD, sentence("CAD", "0.72", "USD"));
  expect(sentBy(api, person)).toHaveLength(2);
  expect(await draftOf(page, person)).toMatchObject({ marked: [] });
  await expect(rate(page, "USD", "RUB")).toHaveValue("91");
});

test("nothing of a refusal is dropped, and each reason stands where its field is", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  api.for(person.subject).refuses(POST, 422, "validation_error", {
    fields: [
      { path: "quoted_on", reason: "invalid_date" },
      { path: "source", reason: "too_long" },
      { path: "quote_currency", reason: "unknown_currency" },
      { path: "somewhere.else", reason: "missing" },
    ],
  });
  await open(page, UPDATE);
  await source(page).fill(SOURCE);
  await rate(page, "CAD", "USD").fill("0.72");
  await rate(page, "USD", "RUB").fill("91");
  await ownSource(page, "USD", "RUB").fill("Bank C");
  await save(page).click();

  await expect(ownSource(page, "USD", "RUB")).toHaveAccessibleDescription(
    reasonText("too_long"),
  );
  await expect(day(page)).toHaveAccessibleDescription(
    reasonText("invalid_date"),
  );
  await expect(source(page)).toHaveAccessibleDescription(
    new RegExp(`^${reasonText("too_long")}`),
  );
  const listed = (name: string, label: string, reason: string) =>
    expect(row(page, name).getByRole("alert")).toContainText(
      text("form.labelled", { label, reason: reasonText(reason) }),
    );
  await listed(CAD, text("rate.day"), "invalid_date");
  await listed(CAD, text("rate.source"), "too_long");
  await listed(CAD, text("rate.currency"), "unknown_currency");
  await listed(CAD, text("form.other_path"), "missing");
  await listed(RUB, text("rate.day"), "invalid_date");
  await expect(row(page, RUB).getByRole("alert")).not.toContainText(
    text("rate.source"),
  );
  expect(sentBy(api, person)).toHaveLength(2);
  await checkScreen(page, { refused: 422 });
});

test("another person in the same browser ends the page, and nothing more is sent", async ({
  page,
  context,
  api,
  keycloak,
  person,
}) => {
  ledger(api, person);
  await open(page, UPDATE);
  await typeRates(page);
  const first = api.holdBody(POST);
  await save(page).click();
  await first.reached;
  const other = newPerson(api);
  ledger(api, other);
  keycloak.signsIn(other);
  await context.clearCookies();
  const tab = await context.newPage();
  listen(tab);
  await open(tab, "/?on=2026-10-31");
  first.release();

  await expect(
    main(page).getByText(text("form.other_person"), { exact: true }),
  ).toBeVisible();
  await expect(main(page).getByRole("alert")).toHaveCount(1);
  await expect(main(page).getByRole("textbox")).toHaveCount(0);
  await expect(save(page)).toHaveCount(0);
  expect(await markup(page)).not.toContain(SOURCE);
  expect(sentBy(api, person)).toEqual([CAD_BODY]);
  expect(sentBy(api, other)).toEqual([]);
  expect(await draftOf(page, person)).toMatchObject({ marked: [] });
});

/** The session ends as usual, and then the browser waits for a page of Keycloak that is never answered. */
async function keycloakIsSilent(page: Page, keycloak: StandInKeycloak) {
  const asked = Promise.withResolvers<undefined>();
  await page.route("**/auth/sign-out", async (route) => {
    const response = await route.fetch({ maxRedirects: 0 });
    keycloak.hangs();
    await route.fulfill({ response });
    asked.resolve(undefined);
  });
  return { asked: asked.promise };
}

test("signing out in the middle of a run sends and writes nothing more", async ({
  page,
  api,
  keycloak,
  person,
}) => {
  ledger(api, person);
  await open(page, UPDATE);
  await typeRates(page);
  const silent = await keycloakIsSilent(page, keycloak);
  // The page says what it has by itself, because Playwright can't ask one that is about to leave.
  const told = Promise.withResolvers<string[]>();
  await page.exposeFunction("tell", (kept: string[]) => {
    told.resolve(kept);
  });
  await page.evaluate(
    ([prefix, stopped]) => {
      new MutationObserver((_, observer) => {
        const said = [...document.querySelectorAll('main [role="alert"]')];
        if (!said.some((it) => it.textContent === stopped)) return;
        observer.disconnect();
        setTimeout(() => {
          const { tell } = window as unknown as {
            tell: (kept: string[]) => void;
          };
          tell(
            Object.keys(sessionStorage).filter((key) => key.startsWith(prefix)),
          );
        });
      }).observe(document.body, {
        subtree: true,
        childList: true,
        characterData: true,
      });
    },
    [DRAFT_PREFIX, text("form.signed_out")] as const,
  );
  const first = api.holdBody(POST);
  await save(page).click();
  await first.reached;
  // It would wait for the page that never comes.
  page
    .getByRole("button", { name: text("sign_out.button") })
    .click()
    .catch(() => undefined);
  await silent.asked;
  first.release();

  expect(await told.promise).toEqual([]);
  expect(sentBy(api, person)).toEqual([CAD_BODY]);
});

test("if the browser can't note a row down, the run stops before it", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, UPDATE);
  await typeRates(page);
  await page.evaluate(() => {
    const keep = sessionStorage.setItem.bind(sessionStorage);
    Storage.prototype.setItem = function (key, value) {
      const { isFull } = window as unknown as { isFull?: boolean };
      if (this === sessionStorage && isFull) throw new DOMException("Full");
      if (this === sessionStorage) keep(key, value);
    };
  });
  const first = api.holdBody(POST);
  await save(page).click();
  await first.reached;
  await page.evaluate(() => {
    Object.assign(window, { isFull: true });
  });
  first.release();

  await isSaved(page, CAD, sentence("CAD", "0.72", "USD"));
  await expect(main(page).getByRole("alert").first()).toHaveText(
    text("form.not_noted"),
  );
  await expect(page.getByText(text("form.not_kept"))).toBeVisible();
  expect(sentBy(api, person)).toEqual([CAD_BODY]);
});

test("nothing can be typed before the page is hydrated", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, UPDATE);
  const scripts = Promise.withResolvers<undefined>();
  await page.route("**/static/*.js", async (route) => {
    await scripts.promise;
    await route.continue();
  });
  await page.goto(UPDATE, { waitUntil: "commit" });
  await expect(rate(page, "CAD", "USD")).toBeDisabled();
  await expect(day(page)).toHaveValue("2026-10-31");
  await expect(save(page)).toBeDisabled();
  scripts.resolve(undefined);
  await expect(rate(page, "CAD", "USD")).toBeEditable();
});

test("with amounts hidden the total is, and the rates and prices aren't", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, UPDATE);
  const total = row(page, text("update.total", { day: CHOSEN }));
  await expect(total).toContainText(
    text("assets.total_partial", { amount: "19,859.07", currency: "USD" }),
  );
  await expect(total).toContainText(text("assets.missing"));
  await expect(total).toContainText(
    text("unvalued.rate", { from: "CAD", into: "USD", day: CHOSEN }),
  );
  await page.getByRole("button", { name: text("amounts.hide") }).click();

  await expect(total).toContainText(text("amount.hidden"));
  expect(await markup(page)).not.toContain("19,859.07");
  await expect(row(page, GEL)).toContainText("2.70");
  await checkScreen(page);
});

test("what can't be entered has no row, and is named in what keeps the total partial", async ({
  page,
  api,
  person,
}) => {
  const all = portfolio();
  ledger(api, person, {
    holdings: [
      ...all.holdings,
      {
        ...held(ACCOUNT.current, ASSET.gel, "1", null),
        quantity: null,
        availability: null,
        history_status: "before_first_anchor",
        reason: "unknown_quantity",
      },
    ],
  });
  await open(page, UPDATE);

  await expect(main(page).getByRole("heading", { level: 2 })).toHaveCount(6);
  const total = row(page, text("update.total", { day: CHOSEN }));
  await expect(total).toContainText(text("unvalued.quantity"));
  await expect(total).toContainText("GEL");
});

test.describe("a screen of its own for", () => {
  test("a day that no calendar has", async ({ page, api, person }) => {
    ledger(api, person);
    await open(page, "/rates/update?on=2026-02-30");
    await expect(main(page)).toContainText(text("assets.no_day"));
    await expect(main(page).getByRole("textbox")).toHaveCount(0);
    await checkScreen(page);
  });

  test("somebody who holds nothing", async ({ page, api, person }) => {
    ledger(api, person, nothing());
    await open(page, UPDATE);
    await expect(main(page)).toContainText(text("assets.empty"));
    await expect(main(page).getByRole("textbox")).toHaveCount(0);
    await checkScreen(page);
  });

  test("nothing to update, and then there is no way here", async ({
    page,
    api,
    person,
  }) => {
    ledger(api, person, {
      holdings: [held(ACCOUNT.wallet, ASSET.ether, "1", "3000.00")],
      quotes: [],
      totals: totals("3000.00", "3000.00"),
    });
    await open(page, "/rates?on=2026-10-31");
    await expect(
      page.getByRole("link", { name: text("update.all"), exact: true }),
    ).toHaveCount(0);
    await open(page, UPDATE);
    await expect(main(page)).toContainText(
      text("update.nothing", { day: CHOSEN }),
    );
    await expect(main(page).getByRole("textbox")).toHaveCount(0);
    await expect(main(page)).toContainText(
      text("assets.total", { amount: "3,000.00", currency: "USD" }),
    );
    await checkScreen(page);
  });
});

test("long names wrap at every width", async ({ page, api, person }) => {
  const all = portfolio();
  const long = "Verylongname".repeat(20);
  ledger(api, person, {
    assets: all.assets.map((it) =>
      it.id === ASSET.share ? { ...it, name: long } : it,
    ),
  });
  await open(page, UPDATE);
  await expect(row(page, long)).toBeVisible();
  await checkScreen(page);
});

test("a row that nobody could look up takes no other currency, and Look again keeps the focus", async ({
  page,
  api,
  person,
}) => {
  const ether = held(ACCOUNT.wallet, ASSET.ether, "0.995", null);
  ledger(api, person, {
    holdings: [{ ...ether, reason: "missing_price" }],
    quotes: [],
  });
  api.for(person.subject).sends("GET /quotes", 500, "{}");
  await open(page, UPDATE);
  const currency = main(page).getByRole("combobox", {
    name: text("update.currency_of", { asset: "Ether" }),
  });
  await source(page).fill(SOURCE);
  await field(page, text("rate.worth_price", { asset: "Ether" })).fill("3000");
  await currency.selectOption("USD");
  api.closeAfterRequest(POST);
  await save(page).click();
  await expect(row(page, "Ether").getByRole("alert")).toContainText(
    text("form.not_asked"),
  );

  await currency.selectOption("RUB");
  await expect(currency).toHaveValue("USD");

  const look = api.holdBody("GET /quotes");
  await lookAgain(page).click();
  await look.reached;
  await expect(row(page, "Ether").getByRole("status")).toContainText(
    text("form.finding_out"),
  );
  await expect(lookAgain(page)).toBeFocused();
  look.release();
});

test("if the ledger goes silent after a row was saved, the rows stay on the screen", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, UPDATE);
  await typeRates(page, { gel: "" });
  const first = api.holdBody(POST);
  await save(page).click();
  await first.reached;
  const lost = api.closeAfterRequest(POST);
  api.for(person.subject).sends("GET /quotes", 500, "{}");
  api.for(person.subject).sends("GET /portfolio/summary", 500, "{}");
  first.release();
  await lost.reached;

  await expect(row(page, RUB).getByRole("alert")).toContainText(
    text("form.not_asked"),
  );
  await isSaved(page, CAD, sentence("CAD", "0.72", "USD"));
  await expect(main(page)).toContainText(text("rows.read_before"));
});

test("a look-up that ends without an answer leaves the rows as they are, and can be repeated", async ({
  page,
  api,
  keycloak,
  person,
}) => {
  const mine = ledger(api, person);
  api.for(person.subject).sends("GET /quotes", 500, "{}");
  await open(page, UPDATE);
  await source(page).fill(SOURCE);
  await rate(page, "CAD", "USD").fill("0.72");
  api.closeAfterRequest(POST);
  await save(page).click();
  const lost = row(page, CAD);
  await expect(lost.getByRole("alert")).toContainText(text("form.not_asked"));
  holds(api, person, mine);

  // The question about the assets waits, and meanwhile a new date is on its way.
  const assetsAsked = () =>
    api.requests(person.subject).filter(({ call }) => call === "GET /assets")
      .length;
  const look = api.holdBody("GET /assets");
  await lookAgain(page).click();
  await look.reached;
  const settings = api.holdBody("GET /settings");
  const before = assetsAsked();
  await page.getByLabel(text("view.date"), { exact: true }).fill("2026-10-30");
  await page.getByRole("button", { name: text("view.apply") }).click();
  await settings.reached;
  await expect.poll(assetsAsked).toBeGreaterThan(before);
  // The session ends under the look-up, which leads to sign in. React Router drops that for the newer navigation.
  api.refusesToken(keycloak.issued().at(-3) ?? "");
  keycloak.refusesRefresh();
  const answered = page.waitForResponse(
    (it) => it.request().method() === "POST",
  );
  look.release();
  await answered;
  settings.release();

  await expect(page).toHaveURL("/rates/update?on=2026-10-30");
  await expect(lost.getByRole("alert")).toContainText(text("form.unknown"));
  await expect(lost.getByRole("status")).toBeEmpty();
  await expect(rate(page, "CAD", "USD")).not.toBeEditable();
  await keycloak.reset();
  keycloak.signsIn(person);
  await lookAgain(page).click();
  await expect(lost.getByRole("group")).toContainText(text("form.not_there"));
  await expect(rate(page, "CAD", "USD")).toBeEditable();
});
