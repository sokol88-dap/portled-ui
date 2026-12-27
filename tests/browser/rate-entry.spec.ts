import { expect, type Locator, type Page } from "@playwright/test";

import type { Quote, QuoteRequest } from "../../app/contract/api";
import { DRAFT_PREFIX, SIGNED_OUT_AT } from "../../app/forms/drafts";
import type { Values, Version } from "../../app/forms/values";
import { reasonText } from "../../app/text/codes";
import { text } from "../../app/text/text";
import { elevenMinutesLater, MOVING_CLOCK } from "../support/moving-clock";
import {
  ACCOUNT,
  ASSET,
  group,
  held,
  holds,
  type Portfolio,
  portfolio,
  quote,
  recordedQuote,
  totals,
} from "../support/portfolio";
import { type Server, startServer } from "../support/server";
import type { StandInApi } from "../support/stand-in-api";
import { StandInKeycloak } from "../support/stand-in-keycloak";
import { newPerson, type Person } from "../support/visitor";
import { checkScreen, listen, markup, open, untilHydrated } from "./screen";
import { test } from "./test";

const POST = "POST /quotes";
const START = "/?on=2026-10-31";
const FORM = "/rates/new?currency=CAD&quote_currency=USD";
const RATE = `${FORM}&return_to=%2F&on=2026-10-31`;
const PRICE = `/rates/new?asset_id=${ASSET.ether}&return_to=%2F&on=2026-10-31`;
const CHOSEN = "31 Oct 2026";
const SOURCE = "Bank E, website";

const heading = (page: Page) => page.getByRole("heading", { level: 1 });
const main = (page: Page) => page.getByRole("main");
const button = (page: Page, name: string) =>
  main(page).getByRole("button", { name, exact: true });
const link = (page: Page, name: string) =>
  page.getByRole("link", { name, exact: true });

const price = (page: Page, asset = "CAD", currency = "USD") =>
  page.getByRole("textbox", { name: text("rate.worth", { asset, currency }) });
const day = (page: Page) => page.getByLabel(text("rate.day"), { exact: true });
const source = (page: Page) =>
  page.getByRole("textbox", { name: text("rate.source") });
const save = (page: Page) => button(page, text("form.save"));
const saveAgain = (page: Page) => button(page, text("form.save_again"));
const discard = (page: Page) => button(page, text("form.discard"));
const lookAgain = (page: Page) => button(page, text("form.look_again"));
const goBack = (page: Page) => button(page, text("form.go_back"));
const turn = (page: Page) => button(page, text("rate.turn"));
/** What the ledger holds now, as the form shows it. */
const current = (page: Page) =>
  page.getByRole("region", { name: text("form.current") });

const sentence = (
  number: string,
  { asset = "CAD", currency = "USD", on = CHOSEN } = {},
) => text("rate.sentence", { asset, price: number, currency, day: on });

async function type(
  page: Page,
  { number = "0.72", from = SOURCE } = {},
): Promise<void> {
  await price(page).fill(number);
  await source(page).fill(from);
}

const BODY = {
  currency: "CAD",
  quote_currency: "USD",
  price: "0.72",
  quoted_on: "2026-10-31",
  source: SOURCE,
};
const QUOTE = recordedQuote(ASSET.cad, "USD", "0.72", "2026-10-31", SOURCE);

/** The made-up portfolio, in which one Canadian rate completes the total. The numbers are written down, not worked out. */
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
    const { price, quote_currency, quoted_on, source } = sent;
    const made = recordedQuote(
      sent.asset_id ?? ASSET.cad,
      quote_currency,
      price,
      quoted_on,
      source,
    );
    mine.recordedQuotes.push(made);
    mine.holdings = mine.holdings.map((it) =>
      it.asset_id === ASSET.cad
        ? held(ACCOUNT.canada, ASSET.cad, "3400", "2448.00")
        : it,
    );
    mine.totals = totals("22307.07", "17692.26");
    mine.groups.country[0] = group("CA", "2448.00", "2448.00");
    mine.quotes = [
      ...mine.quotes,
      quote(ASSET.cad, "USD", "0.72", "2026-10-31", source),
    ];
    return made;
  });
  return mine;
}

const callsOf = (api: StandInApi, { subject }: Person) =>
  api.requests(subject).map(({ call }) => call);
/** The bodies of the quotes that the ledger was sent. */
const sentBy = (api: StandInApi, { subject }: Person) =>
  api
    .requests(subject)
    .filter(({ call }) => call === POST)
    .map(({ body }) => body);
const looksOf = (api: StandInApi, person: Person) =>
  callsOf(api, person).filter((call) => call === "GET /quotes").length;

interface Stored {
  values: Values;
  marked: Version[];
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
const keyOf = ({ id }: Person, address = FORM) =>
  `${DRAFT_PREFIX}${id}:${address}`;
const draftOf = async (page: Page, person: Person, address = FORM) =>
  (await draftsIn(page))[keyOf(person, address)];

/** Nothing that a person does changes the fields or what is stored. */
async function isLocked(page: Page, person: Person): Promise<void> {
  const shown = async () => ({
    price: await price(page).inputValue(),
    day: await day(page).inputValue(),
    source: await source(page).inputValue(),
    stored: await draftOf(page, person),
  });
  const before = await shown();
  await price(page).focus();
  await page.keyboard.type("9");
  await day(page).focus();
  await page.keyboard.type("01012025");
  await page.keyboard.press("ArrowUp");
  await source(page).focus();
  await page.keyboard.type("x");
  await turn(page).click();
  await expect(price(page)).toBeVisible();
  expect(await shown()).toEqual(before);
}

/** A server of the test's own, with its own Keycloak, that the test can kill and start again at the same address. */
async function ownServer(
  api: StandInApi,
  nodeArguments: readonly string[] = [],
) {
  const keycloak = await StandInKeycloak.start();
  const environment = {
    ...keycloak.environment(),
    PORTLED_UI_API_URL: api.url,
  };
  let server: Server = await startServer(environment, nodeArguments);
  keycloak.serves(server.publicUrl);
  const { port, publicUrl } = server;
  const person = newPerson(api);
  keycloak.signsIn(person);
  return {
    keycloak,
    person,
    publicUrl,
    now: () => server,
    async restarts() {
      server.signal("SIGKILL");
      await server.exited;
      return async () => {
        server = await startServer(
          { ...environment, PORTLED_UI_LISTEN__PORT: `${port}` },
          nodeArguments,
        );
      };
    },
    async stop() {
      await server.stop();
      await keycloak.stop();
    },
  };
}

test.describe("a rate", () => {
  test("that is missing on the assets screen completes the total", async ({
    page,
    api,
    person,
  }) => {
    ledger(api, person);
    await open(page, `${START}&group=currency`);
    await link(page, text("rate.add_rate")).click();

    await expect(heading(page)).toHaveText(text("rate.title"));
    await expect(page).toHaveTitle(
      text("page.title", { page: text("rate.title") }),
    );
    await expect(day(page)).toHaveValue("2026-10-31");
    await expect(source(page)).toHaveValue("");
    await type(page);
    await save(page).click();

    await expect(page).toHaveURL("/?group=currency&on=2026-10-31");
    await expect(
      main(page).getByText(
        text("assets.total", { amount: "22,307.07", currency: "USD" }),
      ),
    ).toBeVisible();
    await expect(page.getByText(text("assets.missing"))).toHaveCount(0);
    await expect(
      page.getByRole("status").getByText(text("form.saved"), { exact: true }),
    ).toBeVisible();
    expect(sentBy(api, person)).toEqual([BODY]);
    expect(await draftsIn(page)).toEqual({});
    await checkScreen(page);
  });

  test("that is missing on the screen of the rates isn't there any more", async ({
    page,
    api,
    person,
  }) => {
    ledger(api, person);
    await open(page, "/rates?on=2026-10-31&in=USD");
    await link(page, text("rate.add_rate")).click();
    await type(page);
    await source(page).press("Enter");

    await expect(page).toHaveURL("/rates?on=2026-10-31&in=USD");
    await expect(
      page.getByText(text("rates.none_missing", { into: "USD" })),
    ).toBeVisible();
    await expect(link(page, text("rate.add_rate"))).toHaveCount(0);
    expect(sentBy(api, person)).toEqual([BODY]);
  });

  test("is sent in the direction that it says, and turning it round empties the gap", async ({
    page,
    api,
    person,
  }) => {
    ledger(api, person);
    await open(page, RATE);
    const saved = (number: string, asset: string, currency: string) =>
      page.getByText(
        text("rate.to_save", {
          asset,
          price: number,
          currency,
          day: CHOSEN,
        }),
      );
    await type(page, { number: "0.7" });
    // With the decimals of the currency that the price is in.
    await expect(saved("0.70", "CAD", "USD")).toBeVisible();
    await expect(page.getByText(text("rate.turned"))).toHaveCount(0);

    await turn(page).click();
    await expect(price(page)).toHaveCount(0);
    const other = price(page, "USD", "CAD");
    await expect(other).toHaveValue("");
    await expect(
      page.getByRole("status").getByText(text("rate.turned")),
    ).toBeVisible();
    await expect(source(page)).toHaveValue(SOURCE);
    await other.fill("1.39");
    await expect(saved("1.39", "USD", "CAD")).toBeVisible();
    await save(page).click();

    await expect(page).toHaveURL(START);
    expect(sentBy(api, person)).toEqual([
      { ...BODY, currency: "USD", quote_currency: "CAD", price: "1.39" },
    ]);
  });

  for (const { currency, quoteCurrency } of [
    { currency: "CHF", quoteCurrency: "CAD" },
    { currency: "CAD", quoteCurrency: "CHF" },
  ])
    test(`of 1 ${currency} in ${quoteCurrency}, one of which is new to the person`, async ({
      page,
      api,
      person,
    }) => {
      ledger(api, person);
      await open(
        page,
        `/rates/new?currency=${currency}&quote_currency=${quoteCurrency}&on=2026-10-31&in=CHF`,
      );
      await price(page, currency, quoteCurrency).fill("1,300.50");
      await source(page).fill(SOURCE);
      await save(page).click();

      await expect(page).toHaveURL("/?on=2026-10-31&in=CHF");
      expect(sentBy(api, person)).toEqual([
        { ...BODY, currency, quote_currency: quoteCurrency, price: "1300.50" },
      ]);
    });

  test("of a later day is saved, and the note says that it isn't counted yet", async ({
    page,
    api,
    person,
  }) => {
    ledger(api, person);
    await open(page, RATE);
    await type(page);
    await day(page).fill("2026-11-02");
    await save(page).click();

    await expect(page).toHaveURL(START);
    await expect(
      page
        .getByRole("status")
        .getByText(
          text("form.not_counted", { day: "2 Nov 2026", shown: CHOSEN }),
        ),
    ).toBeVisible();
    await checkScreen(page);
    await link(page, text("view.show_day", { day: "2 Nov 2026" })).click();
    await expect(page).toHaveURL("/?on=2026-11-02");
    await expect(page.getByText("2 Nov 2026").first()).toBeVisible();
  });
});

test("a price names its asset, and its currency is chosen", async ({
  page,
  api,
  person,
}) => {
  const ether = held(ACCOUNT.wallet, ASSET.ether, "0.995", null);
  ledger(api, person, {
    holdings: [{ ...ether, reason: "missing_price" }],
  });
  await open(page, START);
  await link(page, text("rate.add_price")).click();
  await expect(heading(page)).toHaveText(text("rate.title_price"));
  await checkScreen(page);

  const field = page.getByRole("textbox", {
    name: text("rate.worth_price", { asset: "Ether" }),
  });
  const currency = main(page).getByRole("combobox", {
    name: text("rate.currency"),
  });
  // The currency of the total would often be the wrong one.
  await expect(currency).toHaveValue("");
  await expect(turn(page)).toHaveCount(0);
  await field.fill("3000");
  await source(page).fill("Exchange");
  await save(page).click();
  await expect(currency).toHaveAccessibleDescription(reasonText("missing"));
  await expect(currency).toBeFocused();
  expect(sentBy(api, person)).toEqual([]);

  await currency.selectOption("USD");
  await expect(
    page.getByText(
      text("rate.to_save", {
        asset: "Ether",
        price: "3,000.00",
        currency: "USD",
        day: CHOSEN,
      }),
    ),
  ).toBeVisible();
  await save(page).click();
  await expect(page).toHaveURL(START);
  expect(sentBy(api, person)).toEqual([
    {
      asset_id: ASSET.ether,
      quote_currency: "USD",
      price: "3000",
      quoted_on: "2026-10-31",
      source: "Exchange",
    },
  ]);
});

test.describe("what the ledger refuses", () => {
  test("stands beside its field, and the next Save works", async ({
    page,
    api,
    person,
  }) => {
    ledger(api, person);
    api.for(person.subject).refuses(POST, 422, "validation_error", {
      fields: [{ path: "price", reason: "not_positive" }],
    });
    await open(page, RATE);
    await type(page, { number: "0.00" });
    await save(page).click();

    await expect(price(page)).toBeFocused();
    await expect(price(page)).toHaveAttribute("aria-invalid", "true");
    await expect(price(page)).toHaveAccessibleDescription(
      reasonText("not_positive"),
    );
    await expect(page.getByRole("alert")).toContainText(
      reasonText("validation_error"),
    );
    await expect(price(page)).toHaveValue("0.00");
    await expect(source(page)).toHaveValue(SOURCE);
    expect(await draftOf(page, person)).toMatchObject({ marked: [] });
    await checkScreen(page, { refused: 422 });

    ledger(api, person);
    await price(page).fill("0.72");
    // It was about another number.
    await expect(price(page)).not.toHaveAttribute("aria-invalid");
    await save(page).click();
    await expect(page).toHaveURL(START);
    expect(sentBy(api, person)).toHaveLength(2);
    expect(looksOf(api, person)).toBe(0);
  });

  test("stands at the top if no field has it, and nothing is dropped", async ({
    page,
    api,
    person,
  }) => {
    ledger(api, person);
    api.for(person.subject).refuses(POST, 422, "validation_error", {
      fields: [
        { path: "quote_currency", reason: "unknown_currency" },
        { path: "somewhere.else", reason: "missing" },
      ],
    });
    await open(page, RATE);
    await type(page);
    await save(page).click();

    const top = page.getByRole("alert");
    await expect(top).toContainText(
      text("form.labelled", {
        label: text("rate.other_currency"),
        reason: reasonText("unknown_currency"),
      }),
    );
    await expect(top).toContainText(
      text("form.labelled", {
        label: text("form.other_path"),
        reason: reasonText("missing"),
      }),
    );
    await expect(page.locator(":focus")).toContainText(
      reasonText("validation_error"),
    );
    await expect(price(page)).toHaveValue("0.72");
    await expect(save(page)).toBeEnabled();
  });

  test("for a reason that Portled doesn't know has the general sentence and the time", async ({
    page,
    api,
    person,
  }) => {
    ledger(api, person);
    const error = { reason: "too_early", message: "Later", fields: [] };
    api
      .for(person.subject)
      .sends(POST, 409, JSON.stringify({ error }), { "retry-after": "30" });
    await open(page, RATE);
    await type(page);
    await save(page).click();

    const top = page.getByRole("alert");
    await expect(top).toContainText(reasonText("too_early"));
    await expect(top).toContainText(text("ledger.wait", { seconds: 30 }));
    await expect(top.getByRole("time")).toBeVisible();
  });

  for (const { status, reason, title } of [
    {
      status: 403,
      reason: "access_denied",
      title: text("access.none"),
    },
    { status: 404, reason: "not_found", title: text("error.not_found") },
  ] as const)
    test(`with ${status} is a page, and the text stays without its mark`, async ({
      page,
      api,
      person,
    }) => {
      ledger(api, person);
      api.for(person.subject).refuses(POST, status, reason);
      await open(page, RATE);
      await type(page);
      await save(page).click();

      await expect(heading(page)).toHaveText(title);
      if (status === 403) {
        await expect(page.getByText(reasonText(reason))).toBeVisible();
        await expect(button(page, text("sign_out.button"))).toBeVisible();
      } else await expect(link(page, text("action.try_again"))).toHaveCount(0);
      await expect
        .poll(() => draftOf(page, person))
        .toMatchObject({
          values: { price: "0.72", source: SOURCE },
          marked: [],
        });
    });
});

test("what can't be read, and what is missing, sends nothing", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, RATE);
  await save(page).click();
  await expect(price(page)).toHaveAccessibleDescription(text("typed.empty"));
  await expect(price(page)).toBeFocused();
  await expect(source(page)).toHaveAttribute("aria-invalid", "true");
  await checkScreen(page);

  await type(page, { number: "1,300" });
  await day(page).fill("");
  await save(page).click();
  await expect(price(page)).toHaveAccessibleDescription(
    text("typed.comma_without_point"),
  );
  await expect(day(page)).toHaveAccessibleDescription(reasonText("missing"));
  await expect(source(page)).not.toHaveAttribute("aria-invalid");
  expect(sentBy(api, person)).toEqual([]);
  expect(await draftOf(page, person)).toMatchObject({ marked: [] });
});

test("a double click, and Enter pressed twice, send one request, and nothing changes meanwhile", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  api.for(person.subject).refuses(POST, 422, "validation_error", {
    fields: [{ path: "price", reason: "not_positive" }],
  });
  await open(page, RATE);
  await type(page);
  const held = api.holdBody(POST);
  await save(page).dblclick();
  await held.reached;
  await expect(
    page.getByRole("status").getByText(text("form.saving")),
  ).toBeVisible();
  // It keeps the focus, because it isn't disabled.
  await expect(save(page)).toBeFocused();
  await price(page).press("Enter");
  await price(page).press("Enter");
  await isLocked(page, person);
  held.release();

  await expect(price(page)).toHaveAttribute("aria-invalid", "true");
  expect(sentBy(api, person)).toHaveLength(1);
  ledger(api, person);
  await price(page).fill("0.73");
  await price(page).press("Enter");
  await expect(page).toHaveURL(START);
  expect(sentBy(api, person)).toEqual([BODY, { ...BODY, price: "0.73" }]);
});

/** The rate was saved or not, though nobody has heard of it. */
const FATES: readonly { fate: string; quotes: Quote[] }[] = [
  { fate: "saved", quotes: [QUOTE] },
  { fate: "not saved", quotes: [] },
];

/** The form has looked the marked version up, and offers what fits. */
async function hasLookedUp(page: Page, isThere: boolean): Promise<void> {
  await expect(current(page)).toContainText(sentence("0.72"));
  await expect(current(page)).toContainText(
    text(isThere ? "rate.is_there" : "rate.not_there"),
  );
  await expect(price(page)).toHaveValue("0.72");
  await expect(source(page)).toHaveValue(SOURCE);
  await expect(goBack(page)).toHaveCount(isThere ? 1 : 0);
  await expect(isThere ? saveAgain(page) : save(page)).toBeEnabled();
  await expect(discard(page)).toBeEnabled();
}

for (const { fate, quotes } of FATES) {
  const isThere = quotes.length > 0;

  test(`the page is reloaded while the save is under way, and the rate was ${fate}`, async ({
    page,
    api,
    person,
  }) => {
    const mine = ledger(api, person);
    await open(page, RATE);
    await type(page);
    const lost = api.hangAfterRequest(POST);
    await save(page).click();
    await lost.reached;
    mine.recordedQuotes.push(...quotes);
    // The ledger takes its time for the question, too.
    const look = api.holdBody("GET /quotes");
    await page.reload();
    await untilHydrated(page);
    await look.reached;

    await expect(
      page.getByRole("status").getByText(text("form.finding_out")),
    ).toBeVisible();
    await expect(page.getByText(text("form.restored"))).toBeVisible();
    await expect(save(page)).toBeDisabled();
    await expect(discard(page)).toBeDisabled();
    await isLocked(page, person);
    look.release();
    await hasLookedUp(page, isThere);
    expect(sentBy(api, person)).toHaveLength(1);

    if (isThere) await goBack(page).click();
    else await save(page).click();
    await expect(page).toHaveURL(START);
    expect(sentBy(api, person)).toHaveLength(isThere ? 1 : 2);
    expect(await draftsIn(page)).toEqual({});
  });

  test(`the server is killed while the save is under way, and the rate was ${fate}`, async ({
    page,
    api,
  }) => {
    const own = await ownServer(api);
    try {
      const { person } = own;
      const mine = ledger(api, person);
      await open(page, own.publicUrl + RATE);
      await type(page);
      const lost = api.hangAfterRequest(POST);
      await save(page).click();
      await lost.reached;
      const start = await own.restarts();
      mine.recordedQuotes.push(...quotes);

      await expect(heading(page)).toHaveText(text("error.general"));
      await expect(link(page, text("error.start"))).toBeVisible();
      expect((await draftOf(page, person))?.marked).toHaveLength(1);
      await start();
      await link(page, text("action.try_again")).click();
      await hasLookedUp(page, isThere);
      await expect(page).toHaveURL(own.publicUrl + RATE);
      expect(sentBy(api, person)).toHaveLength(1);
    } finally {
      await own.stop();
    }
  });

  test(`the answer is lost, and the rate was ${fate}`, async ({
    page,
    api,
    person,
  }) => {
    const mine = ledger(api, person);
    await open(page, RATE);
    await type(page);
    const lost = api.closeAfterRequest(POST);
    mine.recordedQuotes.push(...quotes);
    await save(page).click();
    await lost.reached;

    await expect(page.getByRole("alert")).toContainText(text("form.unknown"));
    await expect(page.locator(":focus")).toContainText(text("form.unknown"));
    await hasLookedUp(page, isThere);
    await expect(lookAgain(page)).toBeVisible();
    expect(sentBy(api, person)).toHaveLength(1);
    await checkScreen(page, { refused: 502 });
  });
}

test("Enter doesn't save again what the ledger has, and only the button does", async ({
  page,
  api,
  person,
}) => {
  const mine = ledger(api, person);
  mine.recordedQuotes.push(QUOTE);
  await open(page, RATE);
  await type(page);
  api.closeAfterRequest(POST);
  await save(page).click();
  await hasLookedUp(page, true);

  for (const field of [price(page), day(page), source(page)])
    await field.press("Enter");
  // A save would be under way now, and nothing else could be sent.
  const looks = looksOf(api, person);
  await lookAgain(page).click();
  await expect.poll(() => looksOf(api, person)).toBe(looks + 1);
  await hasLookedUp(page, true);
  expect(sentBy(api, person)).toEqual([BODY]);

  // With another price it is a save like any other.
  await price(page).fill("0.75");
  await expect(saveAgain(page)).toHaveCount(0);
  await price(page).fill("0.72");
  await saveAgain(page).dblclick();
  await expect(page).toHaveURL(START);
  expect(sentBy(api, person)).toEqual([BODY, BODY]);
});

test("the server is restarted while the form is half filled, and the text is there", async ({
  page,
  api,
}) => {
  const own = await ownServer(api);
  try {
    const { person } = own;
    ledger(api, person);
    await open(page, own.publicUrl + RATE);
    await turn(page).click();
    await price(page, "USD", "CAD").fill("1.3");
    await day(page).fill("2026-10-30");
    const start = await own.restarts();
    await start();
    await page.reload();
    await untilHydrated(page);

    await expect(price(page, "USD", "CAD")).toHaveValue("1.3");
    await expect(day(page)).toHaveValue("2026-10-30");
    await expect(page.getByText(text("form.restored"))).toBeVisible();
    await expect(page).toHaveURL(own.publicUrl + RATE);
    await expect(save(page)).toBeEnabled();
    expect(looksOf(api, person)).toBe(0);
    // A new session, through Keycloak.
    expect(own.keycloak.signIns(person)).toHaveLength(2);
  } finally {
    await own.stop();
  }
});

test("the session is gone when Save is pressed: the text and the quotes are there, and nothing was sent", async ({
  page,
  context,
  api,
  person,
}) => {
  ledger(api, person, {
    recordedQuotes: [{ ...QUOTE, source: "Another one" }],
  });
  await open(page, RATE);
  await type(page);
  await context.clearCookies({ name: "portled_ui_session" });
  await save(page).click();

  await expect(page.getByText(text("form.restored"))).toBeVisible();
  await hasLookedUp(page, false);
  await expect(current(page)).toContainText("Another one");
  await expect(page).toHaveURL(RATE);
  expect(sentBy(api, person)).toEqual([]);
});

test("if the ledger can't be asked either, only another look is offered until one succeeds", async ({
  page,
  api,
  person,
}) => {
  const mine = ledger(api, person);
  api.for(person.subject).sends("GET /quotes", 500, "{}");
  await open(page, RATE);
  await type(page);
  api.closeAfterRequest(POST);
  await save(page).click();

  const top = page.getByRole("alert");
  await expect(top).toContainText(text("form.unknown"));
  await expect(top).toContainText(text("form.not_asked"));
  await expect(current(page)).toHaveCount(0);
  await expect(save(page)).toBeDisabled();
  await expect(discard(page)).toBeDisabled();
  await checkScreen(page, { refused: 502 });
  await isLocked(page, person);
  // Enter in a field sends nothing either.
  await price(page).press("Enter");
  await lookAgain(page).click();
  await expect.poll(() => looksOf(api, person)).toBeGreaterThan(1);
  await expect(top).toContainText(text("form.not_asked"));
  await expect(save(page)).toBeDisabled();

  mine.recordedQuotes.push(QUOTE);
  holds(api, person, mine);
  await lookAgain(page).click();
  await hasLookedUp(page, true);

  // What is there now isn't what the fields say any more, so newer text can't be lost with one click.
  await price(page).fill("0.75");
  await expect(goBack(page)).toHaveCount(0);
  await expect(save(page)).toBeEnabled();
  expect((await draftOf(page, person))?.values).toMatchObject({
    price: "0.75",
  });
  await price(page).fill("0.72");
  await expect(goBack(page)).toBeVisible();
  await price(page).fill("0.75");
  await save(page).click();
  await expect(page).toHaveURL(START);
  expect(sentBy(api, person)).toEqual([BODY, { ...BODY, price: "0.75" }]);
});

test("two answers are lost, and each version stands with its own sentence and its own answer", async ({
  page,
  api,
  person,
}) => {
  const mine = ledger(api, person);
  await open(page, RATE);
  await type(page);
  api.closeAfterRequest(POST);
  await save(page).click();
  await hasLookedUp(page, false);

  await turn(page).click();
  await price(page, "USD", "CAD").fill("1.39");
  await day(page).fill("2026-10-30");
  api.closeAfterRequest(POST);
  mine.recordedQuotes.push(
    recordedQuote(ASSET.usd, "CAD", "1.39", "2026-10-30", SOURCE),
  );
  await save(page).click();

  const versions = current(page).getByRole("listitem");
  const showsBoth = async () => {
    await expect(goBack(page)).toBeVisible();
    const first = current(page).getByRole("group").first();
    const second = current(page).getByRole("group").last();
    await expect(first).toContainText(sentence("0.72"));
    await expect(first).toContainText(text("rate.not_there"));
    await expect(first).toContainText(text("rate.none_of_day"));
    await expect(second).toContainText(
      sentence("1.39", { asset: "USD", currency: "CAD", on: "30 Oct 2026" }),
    );
    await expect(second).toContainText(text("rate.is_there"));
    await expect(versions).toHaveCount(1);
  };
  await showsBoth();
  await page.reload();
  await untilHydrated(page);
  await showsBoth();
  expect(sentBy(api, person)).toHaveLength(2);
});

test("a look-up that ends without an answer leaves the form as it is, and can be repeated", async ({
  page,
  api,
  keycloak,
  person,
}) => {
  const mine = ledger(api, person);
  api.for(person.subject).sends("GET /quotes", 500, "{}");
  await open(page, RATE);
  await type(page);
  api.closeAfterRequest(POST);
  await save(page).click();
  await expect(page.getByRole("alert")).toContainText(text("form.not_asked"));
  holds(api, person, mine);

  // The question about the assets waits, and meanwhile a new date is on its way.
  const look = api.holdBody("GET /assets");
  await lookAgain(page).click();
  await look.reached;
  const settings = api.holdBody("GET /settings");
  const assets = callsOf(api, person).filter((it) => it === "GET /assets");
  await page.getByLabel(text("view.date"), { exact: true }).fill("2026-10-30");
  await page.getByRole("button", { name: text("view.apply") }).click();
  await settings.reached;
  await expect
    .poll(() => callsOf(api, person).filter((it) => it === "GET /assets"))
    .toHaveLength(assets.length + 1);
  // The session ends under the look-up, which leads to sign in. React Router drops that for the newer navigation.
  api.refusesToken(keycloak.issued().at(-3) ?? "");
  keycloak.refusesRefresh();
  const answered = page.waitForResponse(
    (it) => it.request().method() === "POST",
  );
  look.release();
  await answered;
  settings.release();

  await expect(page).toHaveURL(`${FORM}&return_to=%2F&on=2026-10-30`);
  await expect(page.getByRole("alert")).toContainText(text("form.unknown"));
  await expect(price(page)).toHaveValue("0.72");
  await expect(day(page)).toHaveValue("2026-10-31");
  await expect(save(page)).toBeDisabled();
  await keycloak.reset();
  keycloak.signsIn(person);
  await lookAgain(page).click();
  await hasLookedUp(page, false);
  expect(sentBy(api, person)).toHaveLength(1);
});

test("if the ledger can't be reached nothing was saved, and a reload looks nothing up", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, RATE);
  await type(page);
  await api.refuseConnections();
  await save(page).click();
  await expect(page.getByRole("alert")).toHaveText(text("form.unreachable"));
  await expect(page.locator(":focus")).toContainText(text("form.unreachable"));
  await expect(save(page)).toBeEnabled();
  await api.acceptConnections();

  await page.reload();
  await untilHydrated(page);
  await expect(price(page)).toHaveValue("0.72");
  await expect(save(page)).toBeEnabled();
  await expect(current(page)).toHaveCount(0);
  await save(page).click();
  await expect(page).toHaveURL(START);
  expect(looksOf(api, person)).toBe(0);
  expect(sentBy(api, person)).toEqual([BODY]);
});

test("if the token is over while Keycloak is away, the page says so, and then the rate is looked up", async ({
  page,
  api,
}) => {
  const own = await ownServer(api, MOVING_CLOCK);
  try {
    const { person, keycloak } = own;
    ledger(api, person);
    await open(page, own.publicUrl + RATE);
    await type(page);
    await elevenMinutesLater(own.now(), keycloak);
    await keycloak.refuseConnections();
    await save(page).click();

    await expect(heading(page)).toHaveText(text("sign_in.unavailable"));
    expect(await draftOf(page, person)).toMatchObject({
      values: { price: "0.72" },
      marked: [{ values: { price: "0.72" } }],
    });
    await keycloak.recovers();
    await elevenMinutesLater(own.now(), keycloak);
    await link(page, text("action.try_again")).click();
    await hasLookedUp(page, false);
    expect(sentBy(api, person)).toEqual([]);
  } finally {
    await own.stop();
  }
});

test("a reload keeps what was typed and says so, another date too, and Discard removes it", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, RATE);
  await expect(page.getByText(text("form.restored"))).toHaveCount(0);
  await type(page);
  await page.reload();
  await untilHydrated(page);
  await expect(price(page)).toHaveValue("0.72");
  await expect(source(page)).toHaveValue(SOURCE);
  await expect(
    page.getByRole("status").getByText(text("form.restored")),
  ).toBeVisible();
  await checkScreen(page);

  // It is the same form from another day.
  await open(page, `${FORM}&on=2026-09-30`);
  await expect(price(page)).toHaveValue("0.72");
  await expect(day(page)).toHaveValue("2026-10-31");
  // And another one for another pair.
  await open(page, "/rates/new?currency=CAD&quote_currency=GEL");
  await expect(price(page, "CAD", "GEL")).toHaveValue("");

  await open(page, RATE);
  await discard(page).click();
  await expect(page).toHaveURL(START);
  await expect(heading(page)).toHaveText(text("assets.title"));
  expect(await draftsIn(page)).toEqual({});
  await expect(page.getByText(text("form.saved"), { exact: true })).toHaveCount(
    0,
  );
  await open(page, RATE);
  await expect(price(page)).toHaveValue("");
  expect(sentBy(api, person)).toEqual([]);
});

test("a form that nobody has touched follows the chosen date", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, RATE);
  await expect(day(page)).toHaveValue("2026-10-31");
  await page.getByLabel(text("view.date"), { exact: true }).fill("2026-09-30");
  await page.getByRole("button", { name: text("view.apply") }).click();
  await expect(day(page)).toHaveValue("2026-09-30");
});

test("after a save, a reload and the back button send nothing", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, "/accounts?on=2026-10-31");
  await link(page, text("assets.title")).click();
  await link(page, text("rate.add_rate")).click();
  await type(page);
  await save(page).click();
  // The form itself says "Saved" too, until the next page is there.
  await expect(page).toHaveURL(START);
  const note = page
    .getByRole("status")
    .getByText(text("form.saved"), { exact: true });
  await expect(note).toBeVisible();

  await page.reload();
  await untilHydrated(page);
  // The history entry has it, and the server doesn't, so it comes after the first rendering.
  await expect(note).toBeVisible();
  await checkScreen(page);
  // The entry of the form is that of the page after it now.
  await page.goBack();
  await expect(heading(page)).toHaveText(text("assets.title"));
  await page.goBack();
  await expect(heading(page)).toHaveText(text("accounts.title"));
  expect(sentBy(api, person)).toHaveLength(1);
  expect(looksOf(api, person)).toBe(0);
});

test("a save whose way on is overtaken by a new date stays saved", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, RATE);
  await type(page);
  const summary = api.holdBody("GET /portfolio/summary");
  await save(page).click();
  await summary.reached;
  const on = main(page).getByRole("link", { name: text("form.go_on") });
  await expect(on).toBeVisible();
  await expect(price(page)).toHaveCount(0);
  await expect(save(page)).toHaveCount(0);
  await page.getByLabel(text("view.date"), { exact: true }).fill("2026-10-30");
  await page.getByRole("button", { name: text("view.apply") }).click();

  await expect(page).toHaveURL(`${FORM}&return_to=%2F&on=2026-10-30`);
  summary.release();
  await expect(main(page)).toContainText(text("form.saved"));
  await expect(price(page)).toHaveCount(0);
  await on.click();
  await expect(page).toHaveURL(START);
  await expect(heading(page)).toHaveText(text("assets.title"));
  expect(sentBy(api, person)).toHaveLength(1);
});

/** The ledger has the save and takes its time to say so. Until `answers` its other pages are from before it. */
async function savesSlowly(page: Page, api: StandInApi, mine: Portfolio) {
  const held = api.holdBody(POST);
  await save(page).click();
  await held.reached;
  const after = { ...mine };
  const { holdings, totals, groups, quotes } = portfolio();
  Object.assign(mine, { holdings, totals, groups, quotes });
  return {
    answers() {
      Object.assign(mine, after);
      held.release();
    },
  };
}

test("a page that was opened while the save was under way shows what the save has changed", async ({
  page,
  api,
  person,
}) => {
  const mine = ledger(api, person);
  await open(page, RATE);
  await type(page);
  const slow = await savesSlowly(page, api, mine);
  await link(page, text("assets.title")).click();
  await expect(page).toHaveURL(START);
  await expect(link(page, text("rate.add_rate"))).toBeVisible();
  slow.answers();

  await expect(
    main(page).getByText(
      text("assets.total", { amount: "22,307.07", currency: "USD" }),
    ),
  ).toBeVisible();
  await expect(link(page, text("rate.add_rate"))).toHaveCount(0);
  await expect(page).toHaveURL(START);
  expect(sentBy(api, person)).toEqual([BODY]);
});

test.describe("what doesn't count as a draft", () => {
  const AT = "2026-10-31T09:00:00.000Z";
  const record = (more: Record<string, unknown> = {}) => ({
    values: { price: "0.72", source: SOURCE },
    marked: [],
    changedAt: AT,
    ...more,
  });

  for (const { what, written, signedOutAt } of [
    {
      what: "one from before the last signing out",
      written: JSON.stringify(record()),
      signedOutAt: "2026-10-31T09:00:00.001Z",
    },
    {
      what: "one without a time of signing out",
      written: JSON.stringify(record()),
      signedOutAt: null,
    },
    ...[
      ["one without values", { values: undefined }],
      ["a number for a value", { values: { price: 0.72 } }],
      ["marks that are no list", { marked: { id: "v1" } }],
      ["a time of another form", { changedAt: "yesterday" }],
      ["no time", { changedAt: undefined }],
    ].map(([what, more]) => ({
      what: what as string,
      written: JSON.stringify(record(more as Record<string, unknown>)),
      signedOutAt: AT,
    })),
    { what: "what can't be read", written: "{", signedOutAt: AT },
  ])
    test(what, async ({ page, api, person }) => {
      ledger(api, person);
      await open(page, "/rates");
      await page.evaluate(
        ([key, written, name, at]) => {
          sessionStorage.setItem(key, written);
          if (at === null) localStorage.removeItem(name);
          else localStorage.setItem(name, at);
        },
        [keyOf(person), written, SIGNED_OUT_AT, signedOutAt] as const,
      );
      await open(page, RATE);
      await expect(price(page)).toHaveValue("");
      await expect(page.getByText(text("form.restored"))).toHaveCount(0);
      expect(await draftsIn(page)).toEqual({});

      await type(page);
      await page.reload();
      await untilHydrated(page);
      await expect(price(page)).toHaveValue("0.72");
      await save(page).click();
      await expect(page).toHaveURL(START);
      expect(sentBy(api, person)).toEqual([BODY]);
    });

  test("but the same record after it does", async ({ page, api, person }) => {
    ledger(api, person);
    await open(page, "/rates");
    await page.evaluate(
      ([key, written, name, at]) => {
        sessionStorage.setItem(key, written);
        localStorage.setItem(name, at);
      },
      [keyOf(person), JSON.stringify(record()), SIGNED_OUT_AT, AT] as const,
    );
    await open(page, RATE);
    await expect(price(page)).toHaveValue("0.72");
  });
});

test.describe("another person", () => {
  test("in the same tab finds an empty form, and saves their own", async ({
    page,
    context,
    api,
    keycloak,
    person,
  }) => {
    ledger(api, person);
    await open(page, RATE);
    await type(page);
    const other = newPerson(api);
    ledger(api, other);
    keycloak.signsIn(other);
    await context.clearCookies();
    await open(page, RATE);

    await expect(price(page)).toHaveValue("");
    expect(await draftOf(page, person)).toMatchObject({
      values: { price: "0.72" },
    });
    await type(page, { number: "0.8" });
    await save(page).click();
    await expect(page).toHaveURL(START);
    expect(sentBy(api, other)).toEqual([{ ...BODY, price: "0.8" }]);
    expect(sentBy(api, person)).toEqual([]);
    expect(Object.keys(await draftsIn(page))).toEqual([keyOf(person)]);
  });

  for (const how of ["Save is pressed", "a new date is chosen"] as const)
    test(`in another tab ends the form that is open here once ${how}`, async ({
      page,
      context,
      api,
      keycloak,
      person,
    }) => {
      ledger(api, person);
      await open(page, RATE);
      await type(page);
      const other = newPerson(api);
      ledger(api, other);
      keycloak.signsIn(other);
      await context.clearCookies();
      const tab = await context.newPage();
      listen(tab);
      await open(tab, START);

      if (how === "Save is pressed") {
        await save(page).click();
        await expect(page.getByRole("alert")).toHaveText(
          text("form.other_person"),
        );
        await expect(price(page)).toHaveCount(0);
        await expect(save(page)).toHaveCount(0);
        expect(await markup(page)).not.toContain(SOURCE);
        expect(await markup(page)).not.toContain("0.72");
        await checkScreen(page, { refused: 409 });
        expect(await draftOf(page, person)).toMatchObject({
          values: { price: "0.72" },
          marked: [],
        });
        await link(page, text("form.open_again")).click();
      } else {
        await page
          .getByLabel(text("view.date"), { exact: true })
          .fill("2026-10-30");
        await page.getByRole("button", { name: text("view.apply") }).click();
      }
      await expect(
        page.getByText(text("frame.person", { name: other.name ?? "" })),
      ).toBeVisible();
      await expect(price(page)).toHaveValue("");
      await expect(source(page)).toHaveValue("");
      expect(await markup(page)).not.toContain(SOURCE);
      expect(sentBy(api, person)).toEqual([]);
      expect(sentBy(api, other)).toEqual([]);
    });
});

test.describe("signing out", () => {
  const signOut = (page: Page) =>
    page.getByRole("button", { name: text("sign_out.button") });

  /**
   * The session ends as usual, and then the browser waits for a page of Keycloak that is never answered. `asked` resolves
   * once it does.
   */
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
  /** The page says what it has stored by itself, because Playwright can't ask one that is about to leave. */
  async function tells(page: Page) {
    const told = Promise.withResolvers<string[]>();
    await page.exposeFunction("tell", (kept: string[]) => {
      told.resolve(kept);
    });
    return { kept: told.promise };
  }

  test("removes the draft, and neither typing nor Save does anything after it while Keycloak is silent", async ({
    page,
    api,
    keycloak,
    person,
  }) => {
    ledger(api, person);
    await open(page, RATE);
    await type(page);
    const silent = await keycloakIsSilent(page, keycloak);
    const { kept } = await tells(page);
    await page.evaluate((prefix) => {
      const signingOut = () => {
        setTimeout(() => {
          const field = document.querySelector<HTMLInputElement>(
            'main input[name="price"]',
          );
          // React has a setter of its own on the element, and would take this for its own change.
          const own = Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value",
          );
          own?.set?.call(field, "0.99");
          field?.dispatchEvent(new Event("input", { bubbles: true }));
          document
            .querySelector<HTMLElement>('main button[type="submit"]')
            ?.click();
          setTimeout(() => {
            const { tell } = window as unknown as {
              tell: (kept: string[]) => void;
            };
            tell([
              field?.value ?? "",
              document.querySelector('main [role="alert"]')?.textContent ?? "",
              ...Object.keys(sessionStorage).filter((key) =>
                key.startsWith(prefix),
              ),
            ]);
          });
        });
      };
      window.addEventListener("submit", signingOut, { once: true });
    }, DRAFT_PREFIX);
    // It would wait for the page that never comes.
    signOut(page)
      .click()
      .catch(() => undefined);

    expect(await kept).toEqual(["0.99", text("form.signed_out")]);
    expect(sentBy(api, person)).toEqual([]);
    await silent.asked;
  });

  test("removes the draft of another tab too", async ({
    page,
    context,
    api,
    person,
  }) => {
    ledger(api, person);
    const other = await context.newPage();
    listen(other);
    await open(other, PRICE);
    await source(other).fill(SOURCE);
    expect(Object.keys(await draftsIn(other))).toHaveLength(1);
    await open(page, RATE);
    await type(page);
    await signOut(page).click();

    for (const tab of [page, other]) {
      await expect(tab).toHaveURL("/signed-out");
      expect(await draftsIn(tab)).toEqual({});
    }
  });

  test("lets no answer that comes late write a draft again", async ({
    page,
    api,
    keycloak,
    person,
  }) => {
    ledger(api, person);
    api.for(person.subject).refuses(POST, 422, "validation_error", {
      fields: [{ path: "price", reason: "not_positive" }],
    });
    await open(page, RATE);
    await type(page);
    const silent = await keycloakIsSilent(page, keycloak);
    const { kept } = await tells(page);
    await page.evaluate((prefix) => {
      new MutationObserver((_, observer) => {
        if (document.querySelector('main [aria-invalid="true"]') === null)
          return;
        observer.disconnect();
        setTimeout(() => {
          const { tell } = window as unknown as {
            tell: (kept: string[]) => void;
          };
          tell(
            Object.keys(sessionStorage).filter((key) => key.startsWith(prefix)),
          );
        });
      }).observe(document.body, { subtree: true, attributes: true });
    }, DRAFT_PREFIX);
    const held = api.holdBody(POST);
    await save(page).click();
    await held.reached;
    // It would wait for the page that never comes.
    signOut(page)
      .click()
      .catch(() => undefined);
    await silent.asked;
    held.release();

    expect(await kept).toEqual([]);
  });

  for (const where of ["the form", "another page"] as const)
    test(`isn't undone by a save that is answered late, on ${where}`, async ({
      page,
      api,
      keycloak,
      person,
    }) => {
      const mine = ledger(api, person);
      await open(page, RATE);
      await type(page);
      const slow = await savesSlowly(page, api, mine);
      if (where === "another page") {
        await link(page, text("assets.title")).click();
        await expect(page).toHaveURL(START);
        await expect(link(page, text("rate.add_rate"))).toBeVisible();
      }
      // The session is gone, and the browser still waits to hear where to go.
      const isOver = Promise.withResolvers<undefined>();
      const goesOn = Promise.withResolvers<undefined>();
      await page.route("**/auth/sign-out", async (route) => {
        const response = await route.fetch({ maxRedirects: 0 });
        isOver.resolve(undefined);
        await goesOn.promise;
        await route.fulfill({ response });
      });
      const answered = page.waitForEvent(
        "requestfinished",
        (it) => it.method() === "POST" && it.url().includes("/rates/new.data"),
      );
      // It would wait for the page that comes only later.
      signOut(page)
        .click()
        .catch(() => undefined);
      await isOver.promise;
      const asked: string[] = [];
      page.on("request", (it) => asked.push(new URL(it.url()).pathname));
      slow.answers();
      await answered;
      goesOn.resolve(undefined);

      await expect(page).toHaveURL("/signed-out");
      // Any page of ours would lead to sign in.
      expect(asked.filter((path) => path.endsWith(".data"))).toEqual([]);
      expect(asked).not.toContain("/auth/sign-in");
      expect(await draftsIn(page)).toEqual({});
      expect(keycloak.signIns(person)).toHaveLength(1);
      expect(sentBy(api, person)).toEqual([BODY]);
    });

  test("works though its time can't be written, and what comes back isn't restored", async ({
    page,
    context,
    api,
    keycloak,
    person,
  }) => {
    ledger(api, person);
    const other = await context.newPage();
    listen(other);
    await open(other, PRICE);
    await source(other).fill(SOURCE);
    await open(page, RATE);
    await type(page);
    const [[key, written] = ["", ""]] = await page.evaluate(
      (prefix) =>
        Object.entries(sessionStorage).filter(([key]) =>
          key.startsWith(prefix),
        ) as [string, string][],
      DRAFT_PREFIX,
    );
    await page.evaluate(() => {
      const keep = sessionStorage.setItem.bind(sessionStorage);
      Storage.prototype.setItem = function (key, value) {
        if (this === localStorage) throw new DOMException("Full");
        keep(key, value);
      };
    });
    await signOut(page).click();
    for (const tab of [page, other]) {
      await expect(tab).toHaveURL("/signed-out");
      expect(await draftsIn(tab)).toEqual({});
    }
    expect(keycloak.hasSession(person)).toBe(false);

    // A closed tab comes back once somebody has signed in again.
    await link(page, text("sign_in.again")).click();
    await expect(heading(page)).toHaveText(text("assets.title"));
    await page.evaluate(
      ([key, written]) => {
        sessionStorage.setItem(key, written);
      },
      [key, written] as const,
    );
    await open(page, RATE);
    await expect(price(page)).toHaveValue("");
    await expect(page.getByText(text("form.restored"))).toHaveCount(0);
  });
});

test("if the browser can't keep the text, the form says so and sends nothing before it can", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, RATE);
  await page.evaluate(() => {
    const keep = {
      session: sessionStorage.setItem.bind(sessionStorage),
      local: localStorage.setItem.bind(localStorage),
    };
    Object.assign(window, { isFull: true });
    Storage.prototype.setItem = function (key, value) {
      const { isFull } = window as unknown as { isFull: boolean };
      if (this === localStorage) keep.local(key, value);
      else if (isFull) throw new DOMException("Full");
      else keep.session(key, value);
    };
  });
  await type(page);
  await expect(price(page)).toHaveValue("0.72");
  const warning = page.getByText(text("form.not_kept"));
  await expect(warning).toBeVisible();
  await save(page).click();
  await expect(page.getByRole("alert")).toHaveText(text("form.not_noted"));
  await expect(page.locator(":focus")).toContainText(text("form.not_noted"));
  await expect(save(page)).toBeEnabled();
  await expect(price(page)).toHaveValue("0.72");
  expect(sentBy(api, person)).toEqual([]);

  await page.evaluate(() => {
    Object.assign(window, { isFull: false });
  });
  await save(page).click();
  await expect(page).toHaveURL(START);
  expect(sentBy(api, person)).toEqual([BODY]);
});

test("nothing can be typed before the page is hydrated", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, RATE);
  await type(page);
  const scripts = Promise.withResolvers<undefined>();
  await page.route("**/assets/*.js", async (route) => {
    await scripts.promise;
    await route.continue();
  });
  await page.goto(RATE, { waitUntil: "commit" });
  await expect(price(page)).toBeDisabled();
  await expect(price(page)).toHaveValue("");
  await expect(day(page)).toHaveValue("2026-10-31");
  await expect(day(page)).toBeDisabled();
  await expect(save(page)).toBeDisabled();
  scripts.resolve(undefined);
  await expect(price(page)).toHaveValue("0.72");
  await expect(price(page)).toBeEditable();
});

test("with amounts hidden the source of a quote that is there is in no markup, and the numbers stay", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person, {
    recordedQuotes: [{ ...QUOTE, source: "My letter of 1,234.56" }],
  });
  await open(page, RATE);
  await type(page);
  api.closeAfterRequest(POST);
  await save(page).click();
  await expect(current(page)).toContainText("My letter of 1,234.56");
  await page.getByRole("button", { name: text("amounts.hide") }).click();

  await expect(current(page)).toContainText(text("document.hidden"));
  expect(await markup(page)).not.toContain("My letter");
  await expect(current(page)).toContainText(sentence("0.72"));
  await expect(price(page)).toHaveValue("0.72");
  await expect(source(page)).toHaveValue(SOURCE);
  await checkScreen(page, { refused: 502 });
});

test.describe("an address", () => {
  test("that names no pair and no asset is no page", async ({
    page,
    api,
    person,
  }) => {
    ledger(api, person);
    const response = await open(page, "/rates/new?on=2026-10-31");
    expect(response?.status()).toBe(404);
    await expect(heading(page)).toHaveText(text("error.not_found"));
    await checkScreen(page);
  });

  test("with a day that no calendar has says so, and the draft stays", async ({
    page,
    api,
    person,
  }) => {
    ledger(api, person);
    await open(page, RATE);
    await type(page);
    await open(page, `${FORM}&on=2026-02-30`);
    await expect(page.getByText(text("assets.no_day"))).toBeVisible();
    await expect(price(page)).toHaveCount(0);
    expect(await draftOf(page, person)).toMatchObject({
      values: { price: "0.72" },
    });
    await checkScreen(page);
  });
});

test("a long name wraps, and one from right to left leaves the sentence in its order", async ({
  page,
  api,
  person,
}) => {
  const name = `שלום ${"Example_".repeat(20)}`;
  ledger(api, person, {
    assets: portfolio().assets.map((it) =>
      it.id === ASSET.ether ? { ...it, name } : it,
    ),
  });
  await open(page, PRICE);
  await page
    .getByRole("textbox", {
      name: text("rate.worth_price", { asset: name }),
    })
    .fill("3000");
  await main(page)
    .getByRole("combobox", { name: text("rate.currency") })
    .selectOption("USD");
  const names: Locator = main(page).locator("bdi").filter({ hasText: name });
  expect(await names.count()).toBeGreaterThan(1);
  await checkScreen(page);
});
