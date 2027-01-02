import { expect, type Page } from "@playwright/test";

import type { Asset, AssetChanges, NewAsset } from "../../app/contract/api";
import { reasonText } from "../../app/text/codes";
import { text } from "../../app/text/text";
import { ACCOUNT, ASSET, holds, id, portfolio } from "../support/portfolio";
import { Refusal, type StandInApi } from "../support/stand-in-api";
import type { Person } from "../support/visitor";
import { ownServer } from "./own-server";
import { checkScreen, open, untilHydrated } from "./screen";
import { test } from "./test";

const LIST = "GET /assets";
const DETAIL = "GET /assets/{asset_id}";
const POST = "POST /assets";
const PATCH = "PATCH /assets/{asset_id}";
const VIEW = "?on=2026-10-31&in=USD";
const CATALOG = "/assets" + VIEW;
const TRANSFER = "/operations/new/transfer" + VIEW;
const ISIN = "US0000000002";
const ADDRESS = "0x00a1b2";
const SHARE = {
  id: id(710),
  class: "security",
  name: "Example Share",
  fiat_code: null,
  identifiers: [{ scheme: "isin", value: ISIN }],
} satisfies Asset;
const COIN = {
  id: id(711),
  class: "crypto",
  name: "Sample Token",
  fiat_code: null,
  identifiers: [{ scheme: "contract", value: ADDRESS, network: "example" }],
} satisfies Asset;
const TICKER = {
  scheme: "ticker",
  value: "EX",
  exchange: "EXCHANGE A",
} as const;

const assetPath = (asset: Asset) => `/assets/${asset.id}`;
const main = (page: Page) => page.getByRole("main");
const heading = (page: Page) => main(page).getByRole("heading", { level: 1 });
const field = (page: Page, name: string) =>
  main(page).getByLabel(name, { exact: true });
const button = (page: Page, name: string) =>
  main(page).getByRole("button", { name, exact: true });
const link = (page: Page, name: string) =>
  main(page).getByRole("link", { name, exact: true });
const save = (page: Page) => button(page, text("form.save"));
const row = (page: Page, number: number) =>
  main(page).getByRole("group", {
    name: text("asset_catalog.identifier_row", { number }),
    exact: true,
  });

function catalog(api: StandInApi, person: Person, ...registered: Asset[]) {
  const mine = portfolio();
  mine.assets.push(...registered);
  holds(api, person, mine);
  const ledger = api.for(person.subject);
  ledger.answers(DETAIL, ({ path }) => {
    const one = mine.assets.find(({ id }) => id === path.asset_id);
    if (one === undefined) throw new Refusal(404, "not_found");
    return one;
  });
  return { mine, ledger };
}

const bodies = (api: StandInApi, { subject }: Person, call: string) =>
  api
    .requests(subject)
    .filter((it) => it.call === call)
    .map(({ body }) => body);

async function startAsset(page: Page, asset: Asset) {
  await field(page, text("asset_catalog.name")).fill(asset.name);
  await field(page, text("asset_catalog.class")).selectOption(asset.class);
}

async function addIdentifier(page: Page, number: number, scheme: string) {
  await button(page, text("asset_catalog.add_identifier")).click();
  const added = row(page, number);
  await added.getByLabel(text("asset_catalog.scheme")).selectOption(scheme);
  return added;
}

test("registers a share and finds it by name and ISIN", async ({
  page,
  api,
  person,
}) => {
  const { mine, ledger } = catalog(api, person);
  ledger.answers(POST, () => {
    mine.assets.push(SHARE);
    return SHARE;
  });
  ledger.answers(LIST, ({ query }) => {
    if (query.q === "example share" || query.identifier === ISIN)
      return [SHARE];
    return mine.assets;
  });

  await open(page, "/" + VIEW);
  await link(page, text("asset_catalog.title")).click();
  await expect(page).toHaveURL(CATALOG);
  await expect(heading(page)).toHaveText(text("asset_catalog.title"));
  await link(page, text("asset_catalog.add")).click();
  await startAsset(page, SHARE);
  const isin = await addIdentifier(page, 1, "isin");
  await isin.getByLabel(text("asset_catalog.isin"), { exact: true }).fill(ISIN);
  await checkScreen(page);
  await save(page).click();

  await expect(heading(page)).toHaveText(SHARE.name);
  await expect(main(page).getByText(ISIN, { exact: true })).toBeVisible();
  expect(bodies(api, person, POST)).toEqual([
    {
      class: SHARE.class,
      name: SHARE.name,
      identifiers: SHARE.identifiers,
    } satisfies NewAsset,
  ]);

  await open(page, CATALOG);
  await field(page, text("asset_catalog.search_name")).fill("example share");
  await button(page, text("asset_catalog.search")).click();
  await expect(link(page, SHARE.name)).toBeVisible();
  await expect(
    main(page).getByRole("rowgroup").last().getByRole("row"),
  ).toHaveCount(1);

  await field(page, text("asset_catalog.search_name")).fill("");
  await field(page, text("asset_catalog.search_identifier")).fill(ISIN);
  await button(page, text("asset_catalog.search")).click();
  await expect(link(page, SHARE.name)).toBeVisible();
  await expect(
    main(page).getByRole("rowgroup").last().getByRole("row"),
  ).toHaveCount(1);
  expect(
    api
      .requests(person.subject)
      .filter(
        ({ call, query }) => call === LIST && (query.q ?? query.identifier),
      )
      .map(({ query }) => query),
  ).toEqual([{ q: "example share" }, { identifier: ISIN }]);
  await checkScreen(page);
});

test("registers a coin by network and contract address", async ({
  page,
  api,
  person,
}) => {
  const { mine, ledger } = catalog(api, person);
  ledger.answers(POST, () => {
    mine.assets.push(COIN);
    return COIN;
  });
  await open(page, "/assets/new" + VIEW);
  await startAsset(page, COIN);
  const contract = await addIdentifier(page, 1, "contract");
  await contract.getByLabel(text("asset_catalog.contract")).fill("0X00A1B2");
  await contract.getByLabel(text("asset_catalog.network")).fill("EXAMPLE");
  await save(page).click();

  await expect(heading(page)).toHaveText(COIN.name);
  await expect(main(page).getByText(ADDRESS, { exact: true })).toBeVisible();
  expect(bodies(api, person, POST)).toEqual([
    {
      class: COIN.class,
      name: COIN.name,
      identifiers: [
        { scheme: "contract", value: "0X00A1B2", network: "EXAMPLE" },
      ],
    } satisfies NewAsset,
  ]);
  await checkScreen(page);
});

test("shows invalid_isin beside the refused row", async ({
  page,
  api,
  person,
}) => {
  const { ledger } = catalog(api, person);
  ledger.refuses(POST, 422, "validation_error", {
    fields: [{ path: "identifiers.1.isin.value", reason: "invalid_isin" }],
  });
  await open(page, "/assets/new" + VIEW);
  await startAsset(page, SHARE);
  const ticker = await addIdentifier(page, 1, "ticker");
  await ticker.getByLabel(text("asset_catalog.ticker")).fill(TICKER.value);
  await ticker.getByLabel(text("asset_catalog.exchange")).fill(TICKER.exchange);
  const isin = (await addIdentifier(page, 2, "isin")).getByLabel(
    text("asset_catalog.isin"),
    {
      exact: true,
    },
  );
  await isin.fill("broke-isin");
  await save(page).click();
  await expect(isin).toBeFocused();
  await expect(isin).toHaveAccessibleDescription(reasonText("invalid_isin"));
  await expect(isin).toHaveAttribute("name", "identifiers.1.isin.value");
  await expect(
    ticker.getByLabel(text("asset_catalog.ticker")),
  ).not.toHaveAttribute("aria-invalid", "true");
  await button(page, text("asset_catalog.remove_identifier")).first().click();
  await expect(
    row(page, 1).getByLabel(text("asset_catalog.isin"), { exact: true }),
  ).toHaveAccessibleDescription(reasonText("invalid_isin"));
  await checkScreen(page, { refused: 422 });
});

test("offers to reuse the asset that owns the identifier", async ({
  page,
  api,
  person,
}) => {
  const { ledger } = catalog(api, person, SHARE);
  ledger.refuses(POST, 409, "asset_identifier_exists", { asset_id: SHARE.id });
  await open(page, TRANSFER);
  await field(page, text("entry.amount")).fill("4.125");
  await link(page, text("asset_catalog.add")).click();
  await startAsset(page, SHARE);
  const isin = await addIdentifier(page, 1, "isin");
  await isin.getByLabel(text("asset_catalog.isin"), { exact: true }).fill(ISIN);
  await save(page).click();

  await expect(link(page, text("asset_catalog.existing"))).toHaveAttribute(
    "href",
    new RegExp(assetPath(SHARE)),
  );
  await checkScreen(page, { refused: 409 });
  await link(page, text("asset_catalog.use_existing")).click();
  await expect(page).toHaveURL(TRANSFER);
  await expect(field(page, text("entry.what"))).toHaveValue(SHARE.id);
  await expect(field(page, text("entry.amount"))).toHaveValue("4.125");
  expect(bodies(api, person, POST)).toHaveLength(1);
  expect(bodies(api, person, "POST /operations")).toEqual([]);
});

test("returns to the same operation draft with the new asset selected", async ({
  page,
  api,
  person,
}) => {
  const { mine, ledger } = catalog(api, person);
  ledger.answers(POST, () => {
    mine.assets.push(COIN);
    return COIN;
  });
  await open(page, TRANSFER);
  await field(page, text("entry.from_account")).selectOption(ACCOUNT.brokerC);
  await field(page, text("entry.what")).selectOption(ASSET.share);
  await field(page, text("entry.amount")).fill("9.125");
  await field(page, text("entry.sent_on")).fill("2026-10-28");
  await link(page, text("asset_catalog.add")).click();
  await startAsset(page, COIN);
  const registration =
    new URL(page.url()).searchParams.get("asset_registration") ?? "";
  expect(registration).not.toBe("");
  const contract = await addIdentifier(page, 1, "contract");
  await contract.getByLabel(text("asset_catalog.contract")).fill(ADDRESS);
  await contract.getByLabel(text("asset_catalog.network")).fill("example");
  await page.reload();
  await untilHydrated(page);
  await expect(contract.getByLabel(text("asset_catalog.contract"))).toHaveValue(
    ADDRESS,
  );
  await save(page).click();

  await expect(page).toHaveURL(TRANSFER);
  for (const address of [null, TRANSFER]) {
    if (address !== null) await open(page, address);
    await expect(field(page, text("entry.from_account"))).toHaveValue(
      ACCOUNT.brokerC,
    );
    await expect(field(page, text("entry.sent_on"))).toHaveValue("2026-10-28");
    await expect(field(page, text("entry.amount"))).toHaveValue("9.125");
    await expect(field(page, text("entry.what"))).toHaveValue(COIN.id);
  }
  // A result from the completed registration cannot change the draft again.
  await field(page, text("entry.what")).selectOption(ASSET.share);
  const replay = new URLSearchParams({
    use_asset: `${COIN.id}:${registration}`,
  });
  await open(page, TRANSFER + "&" + replay.toString());
  await expect(page).toHaveURL(TRANSFER);
  await expect(field(page, text("entry.what"))).toHaveValue(ASSET.share);
  await expect(field(page, text("entry.amount"))).toHaveValue("9.125");
  expect(bodies(api, person, POST)).toHaveLength(1);
  expect(bodies(api, person, "POST /operations")).toEqual([]);
  await checkScreen(page);
});

test("replaces the whole identifier list, including clearing every row", async ({
  page,
  api,
  person,
}) => {
  const { mine, ledger } = catalog(api, person, {
    ...SHARE,
    identifiers: [...SHARE.identifiers, TICKER],
  });
  ledger.answers(PATCH, ({ body }) => {
    // The stand-in has checked the request against the contract.
    const next = { ...SHARE, ...(body as AssetChanges) };
    const at = mine.assets.findIndex(({ id }) => id === SHARE.id);
    mine.assets.splice(at, 1, next);
    return next;
  });
  await open(page, assetPath(SHARE) + VIEW);
  await link(page, text("asset_catalog.edit")).click();
  await expect(heading(page)).toHaveText(text("asset_catalog.edit"));
  await checkScreen(page);
  await row(page, 2)
    .getByLabel(text("asset_catalog.exchange"))
    .fill("EXCHANGE B");
  await save(page).click();
  await expect(heading(page)).toHaveText(SHARE.name);
  await expect(
    main(page).getByText("EXCHANGE B", { exact: true }),
  ).toBeVisible();
  await link(page, text("asset_catalog.edit")).click();
  await row(page, 2)
    .getByRole("button", { name: text("asset_catalog.remove_identifier") })
    .click();
  await row(page, 1)
    .getByRole("button", { name: text("asset_catalog.remove_identifier") })
    .click();
  await save(page).click();
  await expect(heading(page)).toHaveText(SHARE.name);
  await expect(main(page).getByText(ISIN, { exact: true })).toHaveCount(0);
  expect(bodies(api, person, PATCH)).toEqual([
    {
      identifiers: [
        ...SHARE.identifiers,
        { ...TICKER, exchange: "EXCHANGE B" },
      ],
    },
    { identifiers: [] },
  ] satisfies AssetChanges[]);
  await checkScreen(page);
});

test("a fiat asset stays read-only", async ({ page, api, person }) => {
  const { mine } = catalog(api, person);
  const dollars = mine.assets.find(({ fiat_code }) => fiat_code === "USD");
  if (dollars === undefined)
    throw new Error("The portfolio needs a fiat asset");
  await open(page, assetPath(dollars) + VIEW);
  await expect(heading(page)).toHaveText(dollars.name);
  await expect(link(page, text("asset_catalog.edit"))).toHaveCount(0);
  await page
    .getByRole("button", { name: text("amounts.hide"), exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: text("amounts.show"), exact: true }),
  ).toBeVisible();
  await expect(heading(page)).toHaveText(dollars.name);
  await checkScreen(page);
  const response = await open(page, assetPath(dollars) + "/edit" + VIEW);
  expect(response?.status()).toBe(404);
  expect(bodies(api, person, PATCH)).toEqual([]);
});

test("after a lost registration answer, shows the ledger's canonical identifier", async ({
  page,
  api,
  person,
}) => {
  const { mine } = catalog(api, person);
  await open(page, TRANSFER);
  await field(page, text("entry.amount")).fill("6.125");
  await link(page, text("asset_catalog.add")).click();
  await startAsset(page, COIN);
  const contract = await addIdentifier(page, 1, "contract");
  await contract.getByLabel(text("asset_catalog.contract")).fill("0X00A1B2");
  await contract.getByLabel(text("asset_catalog.network")).fill("EXAMPLE");
  api.closeAfterRequest(POST);
  mine.assets.push(COIN);
  await save(page).click();

  const current = page.getByRole("region", { name: text("form.current") });
  await expect(current.getByText(ADDRESS, { exact: true })).toBeVisible();
  await expect(current.getByText(text("form.not_there"))).toHaveCount(0);
  const use = current.getByRole("button", {
    name: `Use ${COIN.name} (${ADDRESS} · example)`,
  });
  await expect(use).toBeVisible();
  expect(bodies(api, person, POST)).toHaveLength(1);
  await checkScreen(page, { refused: 502 });
  await use.click();
  await expect(page).toHaveURL(TRANSFER);
  await expect(field(page, text("entry.what"))).toHaveValue(COIN.id);
  await expect(field(page, text("entry.amount"))).toHaveValue("6.125");
  await link(page, text("asset_catalog.add")).click();
  await expect(field(page, text("asset_catalog.name"))).toHaveValue("");
});

const BARE_SHARE: Asset = { ...SHARE, identifiers: [] };
const RENAMED = "Renamed Share";
const NEW = "/assets/new" + VIEW;
const EDIT = assetPath(SHARE) + "/edit" + VIEW;
const nameField = (page: Page) => field(page, text("asset_catalog.name"));
const current = (page: Page) =>
  page.getByRole("region", { name: text("form.current") });

test("an identical identifier-free registration requires an explicit retry after a lost answer", async ({
  page,
  api,
  person,
}) => {
  const { mine, ledger } = catalog(api, person);
  ledger.answers(POST, () => {
    const one = { ...BARE_SHARE, id: id(712) };
    mine.assets.push(one);
    return one;
  });
  await open(page, NEW);
  await startAsset(page, BARE_SHARE);
  api.closeAfterRequest(POST);
  mine.assets.push(BARE_SHARE);
  await save(page).click();
  await expect(current(page)).toContainText(BARE_SHARE.name);
  await page.reload();
  await untilHydrated(page);
  await expect(current(page)).toContainText(BARE_SHARE.name);
  await expect(current(page).getByText(text("form.is_there"))).toHaveCount(0);
  await expect(current(page).getByText(text("form.not_there"))).toHaveCount(0);
  await nameField(page).press("Enter");
  await nameField(page).evaluate((field) => {
    field.closest("form")?.requestSubmit();
  });
  await expect(save(page)).toHaveCount(0);
  expect(bodies(api, person, POST)).toHaveLength(1);
  await button(page, text("form.save_again")).click();
  await expect(heading(page)).toHaveText(BARE_SHARE.name);
  expect(bodies(api, person, POST)).toEqual([
    { class: "security", name: BARE_SHARE.name, identifiers: [] },
    { class: "security", name: BARE_SHARE.name, identifiers: [] },
  ]);
});

test("same-name candidates have distinct reuse actions beside their identifiers", async ({
  page,
  api,
  person,
}) => {
  const first = { ...SHARE, identifiers: [TICKER] };
  const second = {
    ...SHARE,
    id: id(713),
    identifiers: [{ ...TICKER, value: "OTHER" }],
  };
  catalog(api, person, first, second);
  await open(page, TRANSFER);
  await link(page, text("asset_catalog.add")).click();
  await startAsset(page, BARE_SHARE);
  api.closeAfterRequest(POST);
  await save(page).click();

  for (const ticker of [TICKER.value, "OTHER"]) {
    const group = current(page).getByRole("group", {
      name: `${SHARE.name} (${ticker} · ${TICKER.exchange})`,
      exact: true,
    });
    await expect(group.getByText(ticker, { exact: true })).toBeVisible();
    await expect(
      group.getByRole("button", {
        name: `Use ${SHARE.name} (${ticker} · ${TICKER.exchange})`,
        exact: true,
      }),
    ).toBeVisible();
  }
  await checkScreen(page, { refused: 502 });
  await current(page)
    .getByRole("button", {
      name: `Use ${SHARE.name} (OTHER · ${TICKER.exchange})`,
      exact: true,
    })
    .click();
  await expect(page).toHaveURL(TRANSFER);
  await expect(field(page, text("entry.what"))).toHaveValue(second.id);
  expect(bodies(api, person, POST)).toHaveLength(1);
});

function editLedger(api: StandInApi, person: Person) {
  const { mine, ledger } = catalog(api, person, SHARE);
  const replace = (changes: AssetChanges) => {
    const at = mine.assets.findIndex(({ id }) => id === SHARE.id);
    const one = mine.assets[at];
    if (!one) throw new Error("The test share is missing");
    const next = { ...one, ...changes };
    mine.assets.splice(at, 1, next);
    return next;
  };
  ledger.answers(PATCH, ({ body }) => {
    // The stand-in has checked the body against the contract.
    return replace(body as AssetChanges);
  });
  return { ledger, replace };
}

for (const outcome of ["a draft restore", "a lost edit response"] as const) {
  test(`an untouched identifier list is refreshed after ${outcome}`, async ({
    page,
    api,
    person,
  }) => {
    const { replace } = editLedger(api, person);
    await open(page, EDIT);
    await nameField(page).fill(RENAMED);
    replace({ identifiers: [TICKER] });
    if (outcome === "a lost edit response") {
      api.closeAfterRequest(PATCH);
      await save(page).click();
      await expect(current(page)).toContainText(text("form.not_there"));
    } else {
      await page.reload();
      await untilHydrated(page);
      await expect(page.getByText(text("form.restored"))).toBeVisible();
    }
    await expect(nameField(page)).toHaveValue(RENAMED);
    await expect(
      row(page, 1).getByLabel(text("asset_catalog.ticker")),
    ).toHaveValue(TICKER.value);
    await row(page, 1)
      .getByLabel(text("asset_catalog.scheme"))
      .selectOption("isin");
    await row(page, 1).getByLabel(text("asset_catalog.isin")).fill(ISIN);
    await save(page).click();
    await expect(heading(page)).toHaveText(RENAMED);
    const expected = { name: RENAMED, identifiers: SHARE.identifiers };
    expect(bodies(api, person, PATCH)).toEqual(
      outcome === "a lost edit response"
        ? [{ name: RENAMED }, expected]
        : [expected],
    );
  });
}

test("an edit places a ticker refusal beside its exchange and other refusals at the top", async ({
  page,
  api,
  person,
}) => {
  const { ledger } = editLedger(api, person);
  ledger.refuses(PATCH, 422, "validation_error", {
    fields: [
      { path: "identifiers.1.ticker.exchange", reason: "too_long" },
      { path: "identifiers", reason: "too_long" },
    ],
  });
  await open(page, EDIT);
  const ticker = await addIdentifier(page, 2, "ticker");
  await ticker.getByLabel(text("asset_catalog.ticker")).fill(TICKER.value);
  const exchange = ticker.getByLabel(text("asset_catalog.exchange"));
  await exchange.fill(TICKER.exchange);
  await save(page).click();
  await expect(exchange).toHaveAccessibleDescription(reasonText("too_long"));
  await expect(main(page).getByRole("alert")).toContainText(
    text("form.labelled", {
      label: text("asset_catalog.identifiers"),
      reason: reasonText("too_long"),
    }),
  );
  await checkScreen(page, { refused: 422 });
});

for (const call of [POST, PATCH] as const) {
  const creating = call === POST;
  const activity = creating ? "registration" : "edit";
  const formPath = creating ? NEW : EDIT;
  const typed = creating ? SHARE.name : RENAMED;
  const setup = (api: StandInApi, person: Person) => {
    if (!creating) return editLedger(api, person).ledger;
    const { mine, ledger } = catalog(api, person);
    ledger.answers(POST, () => {
      mine.assets.push(BARE_SHARE);
      return BARE_SHARE;
    });
    return ledger;
  };
  async function fill(page: Page) {
    if (creating) await startAsset(page, BARE_SHARE);
    else await nameField(page).fill(RENAMED);
  }

  for (const status of creating ? ([403] as const) : ([403, 404] as const)) {
    test(`${activity} keeps the draft and clears the mark after a ${status}`, async ({
      page,
      api,
      person,
    }) => {
      const ledger = setup(api, person);
      if (status === 403) ledger.refuses(call, 403, "access_denied");
      else ledger.refuses(PATCH, 404, "not_found");
      await open(page, formPath);
      await fill(page);
      await save(page).click();
      await expect(heading(page)).toHaveText(
        text(status === 403 ? "access.none" : "error.not_found"),
      );
      await open(page, formPath);
      await expect(nameField(page)).toHaveValue(typed);
      await expect(current(page)).toHaveCount(0);
      await expect(save(page)).toBeEnabled();
      expect(bodies(api, person, call)).toHaveLength(1);
    });
  }

  test(`${activity} keeps the fields when the API cannot be reached`, async ({
    page,
    api,
    person,
  }) => {
    setup(api, person);
    await open(page, formPath);
    await fill(page);
    await api.refuseConnections();
    try {
      await save(page).click();
      await expect(main(page).getByRole("alert")).toContainText(
        text("form.unreachable"),
      );
      await expect(nameField(page)).toHaveValue(typed);
      expect(bodies(api, person, call)).toHaveLength(0);
    } finally {
      await api.acceptConnections();
    }
    await save(page).click();
    await expect(heading(page)).toHaveText(typed);
    expect(bodies(api, person, call)).toHaveLength(1);
  });

  test(`${activity} restores the draft after session loss without writing to the API`, async ({
    page,
    context,
    api,
    person,
  }) => {
    setup(api, person);
    await open(page, formPath);
    await fill(page);
    await context.clearCookies({ name: "portled_ui_session" });
    await save(page).click();
    await expect(current(page)).toContainText(text("form.not_there"));
    await expect(nameField(page)).toHaveValue(typed);
    await expect(page.getByText(text("form.restored"))).toBeVisible();
    expect(bodies(api, person, call)).toHaveLength(0);
  });

  test(`${activity} writes once on a double click and sends nothing on reload or Back`, async ({
    page,
    api,
    person,
  }) => {
    setup(api, person);
    const origin = creating ? CATALOG : assetPath(SHARE) + VIEW;
    await open(page, origin);
    await link(
      page,
      text(creating ? "asset_catalog.add" : "asset_catalog.edit"),
    ).click();
    await fill(page);
    await save(page).dblclick();
    await expect(heading(page)).toHaveText(typed);
    await page.reload();
    await untilHydrated(page);
    await page.goBack();
    await expect(page).toHaveURL(origin);
    expect(bodies(api, person, call)).toHaveLength(1);
  });

  for (const interruption of ["reload", "restart"] as const) {
    test(`${activity} looks up an interrupted save after a ${interruption}`, async ({
      page,
      api,
      person,
    }) => {
      const own = interruption === "restart" ? await ownServer(api) : null;
      const caller = own?.person ?? person;
      try {
        setup(api, caller);
        await open(page, (own?.publicUrl ?? "") + formPath);
        await fill(page);
        const held = api.hangAfterRequest(call);
        await save(page).click();
        await held.reached;
        if (own) {
          const start = await own.restarts();
          await expect(heading(page)).toHaveText(text("error.general"));
          await start();
          await link(page, text("action.try_again")).click();
        } else {
          await page.reload();
          await untilHydrated(page);
        }
        await expect(current(page)).toContainText(text("form.not_there"));
        await expect(nameField(page)).toHaveValue(typed);
        expect(bodies(api, caller, call)).toHaveLength(1);
      } finally {
        await own?.stop();
      }
    });
  }
}

test("restoring a re-entered ISIN keeps a ticker saved in another tab", async ({
  page,
  context,
  api,
  person,
}) => {
  editLedger(api, person);
  await open(page, EDIT);
  await row(page, 1)
    .getByRole("button", {
      name: text("asset_catalog.remove_identifier"),
    })
    .click();
  const isin = await addIdentifier(page, 1, "isin");
  await isin.getByLabel(text("asset_catalog.isin")).fill(ISIN);
  await nameField(page).fill(RENAMED);

  const other = await context.newPage();
  try {
    await open(other, EDIT);
    const ticker = await addIdentifier(other, 2, "ticker");
    await ticker.getByLabel(text("asset_catalog.ticker")).fill(TICKER.value);
    await ticker
      .getByLabel(text("asset_catalog.exchange"))
      .fill(TICKER.exchange);
    await save(other).click();
    await expect(heading(other)).toHaveText(SHARE.name);
  } finally {
    await other.close();
  }
  await page.reload();
  await untilHydrated(page);
  await expect(nameField(page)).toHaveValue(RENAMED);
  await expect(
    row(page, 2).getByLabel(text("asset_catalog.ticker")),
  ).toHaveValue(TICKER.value);
  await save(page).click();
  await expect(heading(page)).toHaveText(RENAMED);
  expect(bodies(api, person, PATCH)).toEqual([
    { identifiers: [...SHARE.identifiers, TICKER] },
    { name: RENAMED },
  ]);
});

test("registration returns to the dividend underlying asset and preserves its USD payment", async ({
  page,
  api,
  person,
}) => {
  const { mine, ledger } = catalog(api, person);
  ledger.answers(POST, () => {
    mine.assets.push(SHARE);
    return SHARE;
  });
  const address = "/operations/new/dividend" + VIEW;
  await open(page, address);
  await field(page, text("entry.what")).selectOption("USD");
  await field(page, text("entry.net_amount")).fill("80.00");
  await link(page, text("asset_catalog.add_underlying")).click();
  await startAsset(page, SHARE);
  await (
    await addIdentifier(page, 1, "isin")
  )
    .getByLabel(text("asset_catalog.isin"))
    .fill(ISIN);
  await save(page).click();
  await expect(page).toHaveURL(address);
  await expect(field(page, text("entry.paid_on_asset"))).toHaveValue(SHARE.id);
  await expect(field(page, text("entry.what"))).toHaveValue("USD");
  await expect(field(page, text("entry.net_amount"))).toHaveValue("80.00");
  expect(bodies(api, person, "POST /operations")).toEqual([]);
  await checkScreen(page);
});

test("registration returns to the selected FX fee row", async ({
  page,
  api,
  person,
}) => {
  const { mine, ledger } = catalog(api, person);
  ledger.answers(POST, () => {
    mine.assets.push(COIN);
    return COIN;
  });
  const address = "/operations/new/fx" + VIEW;
  await open(page, address);
  await field(page, text("entry.fx_debit_currency")).selectOption("USD");
  const addFee = button(page, text("entry.add_fee"));
  await addFee.click();
  await addFee.click();
  const first = main(page).getByRole("group", {
    name: text("entry.fee_row", { number: 1 }),
    exact: true,
  });
  const second = main(page).getByRole("group", {
    name: text("entry.fee_row", { number: 2 }),
    exact: true,
  });
  await first.getByLabel(text("entry.fee_asset")).selectOption("USD");
  await second.getByLabel(text("entry.fee_amount")).fill("1.25");
  await second
    .getByRole("link", { name: text("asset_catalog.add_fee"), exact: true })
    .click();
  await startAsset(page, COIN);
  const row = await addIdentifier(page, 1, "contract");
  await row.getByLabel(text("asset_catalog.contract")).fill(ADDRESS);
  await row.getByLabel(text("asset_catalog.network")).fill("example");
  await save(page).click();
  await expect(page).toHaveURL(address);
  await expect(second.getByLabel(text("entry.fee_asset"))).toHaveValue(COIN.id);
  await expect(second.getByLabel(text("entry.fee_amount"))).toHaveValue("1.25");
  await expect(first.getByLabel(text("entry.fee_asset"))).toHaveValue("USD");
  await expect(field(page, text("entry.fx_debit_currency"))).toHaveValue("USD");
  expect(bodies(api, person, "POST /operations")).toEqual([]);
  await checkScreen(page);
});

test("registration adds a balance row and preserves the other amounts", async ({
  page,
  api,
  person,
}) => {
  const { mine, ledger } = catalog(api, person);
  ledger.answers(POST, () => {
    mine.assets.push(SHARE);
    return SHARE;
  });
  const address = `/accounts/${ACCOUNT.current}/balances/new` + VIEW;
  await open(page, address);
  await field(page, text("balance.held", { unit: "USD" })).fill("64.25");
  await field(page, text("balance.source")).fill("Statement copy");
  await link(page, text("asset_catalog.add")).click();
  await startAsset(page, SHARE);
  await (
    await addIdentifier(page, 1, "isin")
  )
    .getByLabel(text("asset_catalog.isin"))
    .fill(ISIN);
  await save(page).click();
  await expect(page).toHaveURL(address);
  await page.reload();
  await untilHydrated(page);
  await expect(
    field(page, text("balance.held", { unit: SHARE.name })),
  ).toBeEditable();
  await expect(field(page, text("balance.held", { unit: "USD" }))).toHaveValue(
    "64.25",
  );
  await expect(field(page, text("balance.source"))).toHaveValue(
    "Statement copy",
  );
  expect(bodies(api, person, "POST /balance-snapshots")).toEqual([]);
  await checkScreen(page);
});

for (const [scheme, missing] of [
  ["isin", text("asset_catalog.isin")],
  ["ticker", text("asset_catalog.exchange")],
  ["contract", text("asset_catalog.network")],
] as const) {
  test(`a blank ${scheme} field is refused before the asset request`, async ({
    page,
    api,
    person,
  }) => {
    catalog(api, person);
    await open(page, NEW);
    await startAsset(page, SHARE);
    const identifier = await addIdentifier(page, 1, scheme);
    if (scheme === "ticker")
      await identifier
        .getByLabel(text("asset_catalog.ticker"))
        .fill(TICKER.value);
    if (scheme === "contract")
      await identifier.getByLabel(text("asset_catalog.contract")).fill(ADDRESS);
    await save(page).click();
    const input = identifier.getByLabel(missing, { exact: true });
    await expect(input).toBeFocused();
    await expect(input).toHaveAttribute("aria-invalid", "true");
    await expect(input).toHaveAccessibleDescription(reasonText("missing"));
    expect(bodies(api, person, POST)).toEqual([]);
  });
}

test("an unsolicited asset selection leaves the transfer draft intact", async ({
  page,
  api,
  person,
}) => {
  catalog(api, person, COIN);
  await open(page, TRANSFER);
  await field(page, text("entry.what")).selectOption(ASSET.share);
  await field(page, text("entry.amount")).fill("3.45");
  for (const token of ["asset_id", id(714)]) {
    const selection = new URLSearchParams({ use_asset: `${COIN.id}:${token}` });
    await open(page, TRANSFER + "&" + selection.toString());
    await expect(page).toHaveURL(TRANSFER);
    await expect(field(page, text("entry.what"))).toHaveValue(ASSET.share);
  }
  await page.reload();
  await untilHydrated(page);
  await expect(field(page, text("entry.what"))).toHaveValue(ASSET.share);
  await expect(field(page, text("entry.amount"))).toHaveValue("3.45");
  expect(bodies(api, person, POST)).toEqual([]);
  expect(bodies(api, person, "POST /operations")).toEqual([]);
});

test("re-entering an identical ticker still requires an explicit retry after a lost answer", async ({
  page,
  api,
  person,
}) => {
  const registered = { ...SHARE, identifiers: [TICKER] };
  const { mine } = catalog(api, person);
  await open(page, NEW);
  await startAsset(page, registered);
  const enterTicker = async () => {
    const ticker = await addIdentifier(page, 1, "ticker");
    await ticker.getByLabel(text("asset_catalog.ticker")).fill(TICKER.value);
    await ticker
      .getByLabel(text("asset_catalog.exchange"))
      .fill(TICKER.exchange);
  };
  await enterTicker();
  api.closeAfterRequest(POST);
  mine.assets.push(registered);
  await save(page).click();
  await expect(current(page).getByText(text("form.is_there"))).toBeVisible();
  await row(page, 1)
    .getByRole("button", {
      name: text("asset_catalog.remove_identifier"),
    })
    .click();
  await enterTicker();
  await nameField(page).evaluate((field) => {
    field.closest("form")?.requestSubmit();
  });
  await expect(button(page, text("form.save_again"))).toBeVisible();
  await expect(save(page)).toHaveCount(0);
  expect(bodies(api, person, POST)).toEqual([
    { name: SHARE.name, class: SHARE.class, identifiers: [TICKER] },
  ]);
});

test("editing a ticker and contract keeps line breaks in their values and qualifiers", async ({
  page,
  api,
  person,
}) => {
  const { replace } = editLedger(api, person);
  const ticker = { ...TICKER, value: "AB\nCD", exchange: "EX\nCHANGE" };
  const contract = {
    scheme: "contract",
    value: "DE\nF0",
    network: "net\nwork",
  } as const;
  replace({ identifiers: [ticker, contract] });
  await open(page, EDIT);
  const tickerValue = row(page, 1).getByLabel(text("asset_catalog.ticker"));
  const contractValue = row(page, 2).getByLabel(text("asset_catalog.contract"));
  await expect(tickerValue).toHaveValue(ticker.value);
  await expect(contractValue).toHaveValue(contract.value);
  await expect(
    row(page, 1).getByLabel(text("asset_catalog.exchange")),
  ).toHaveValue(ticker.exchange);
  await expect(
    row(page, 2).getByLabel(text("asset_catalog.network")),
  ).toHaveValue(contract.network);
  for (const value of [tickerValue, contractValue]) {
    await value.focus();
    await value.evaluate((field: HTMLTextAreaElement) => {
      field.setSelectionRange(field.value.length, field.value.length);
    });
    await value.press("Z");
  }
  await save(page).click();
  await expect(heading(page)).toHaveText(SHARE.name);
  expect(bodies(api, person, PATCH)).toEqual([
    {
      identifiers: [
        { ...ticker, value: ticker.value + "Z" },
        { ...contract, value: contract.value + "Z" },
      ],
    },
  ]);
});

test("an abandoned registration cannot change a restored transfer draft", async ({
  page,
  api,
  person,
}) => {
  catalog(api, person, COIN);
  await open(page, TRANSFER);
  await field(page, text("entry.what")).selectOption(ASSET.share);
  await field(page, text("entry.amount")).fill("3.45");
  await link(page, text("asset_catalog.add")).click();
  await expect(nameField(page)).toBeEditable();
  const registration =
    new URL(page.url()).searchParams.get("asset_registration") ?? "";
  expect(registration).not.toBe("");
  await page.goBack();
  await expect(page).toHaveURL(TRANSFER);
  await expect(field(page, text("entry.what"))).toHaveValue(ASSET.share);

  const selection = new URLSearchParams({
    use_asset: `${COIN.id}:${registration}`,
  });
  await open(page, TRANSFER + "&" + selection.toString());
  await expect(page).toHaveURL(TRANSFER);
  await expect(field(page, text("entry.what"))).toHaveValue(ASSET.share);
  await expect(field(page, text("entry.amount"))).toHaveValue("3.45");
  expect(bodies(api, person, POST)).toEqual([]);
  expect(bodies(api, person, "POST /operations")).toEqual([]);
});

test("asset registration stays on the entry when the draft cannot be written", async ({
  page,
  api,
  person,
}) => {
  catalog(api, person);
  await open(page, TRANSFER);
  await field(page, text("entry.amount")).fill("9.125");
  await page.evaluate(() => {
    const store = localStorage.setItem.bind(localStorage);
    Storage.prototype.setItem = function (key, value) {
      if (this === sessionStorage) throw new DOMException("Storage blocked");
      store(key, value);
    };
  });
  await link(page, text("asset_catalog.add")).click();
  await expect(main(page).getByText(text("form.not_kept"))).toBeVisible();
  await expect(page).toHaveURL(TRANSFER);
  await expect(field(page, text("entry.amount"))).toHaveValue("9.125");
  await expect(link(page, text("asset_catalog.add"))).toBeFocused();
  expect(bodies(api, person, POST)).toEqual([]);
  expect(bodies(api, person, "POST /operations")).toEqual([]);
});

test("re-entering an identical ISIN still requires an explicit retry after a lost edit answer", async ({
  page,
  api,
  person,
}) => {
  const { replace } = editLedger(api, person);
  const changed = "US0000000003";
  await open(page, EDIT);
  await row(page, 1).getByLabel(text("asset_catalog.isin")).fill(changed);
  api.closeAfterRequest(PATCH);
  replace({ identifiers: [{ scheme: "isin", value: changed }] });
  await save(page).click();
  await expect(current(page).getByText(text("form.is_there"))).toBeVisible();
  await row(page, 1)
    .getByRole("button", { name: text("asset_catalog.remove_identifier") })
    .click();
  const isin = await addIdentifier(page, 1, "isin");
  const value = isin.getByLabel(text("asset_catalog.isin"));
  await value.fill(changed);
  await value.press("Enter");
  await value.evaluate((input) => {
    input.closest("form")?.requestSubmit();
  });
  await expect(button(page, text("form.save_again"))).toBeVisible();
  await expect(save(page)).toHaveCount(0);
  expect(bodies(api, person, PATCH)).toEqual([
    { identifiers: [{ scheme: "isin", value: changed }] },
  ]);
});

test("catalog filters send and restore embedded line breaks", async ({
  page,
  api,
  person,
}) => {
  const { ledger, mine } = catalog(api, person);
  const q = "Example\nShare";
  const identifier = "AB\nCD";
  ledger.answers(LIST, ({ query }) => {
    if (query.class === "fiat")
      return mine.assets.filter((asset) => asset.class === "fiat");
    return query.q === q && query.identifier === identifier ? [SHARE] : [];
  });
  await open(page, CATALOG);
  const name = field(page, text("asset_catalog.search_name"));
  const code = field(page, text("asset_catalog.search_identifier"));
  const search = button(page, text("asset_catalog.search"));
  await name.fill(q);
  await code.fill(identifier);
  await search.click();
  await expect(link(page, SHARE.name)).toBeVisible();
  await expect(name).toHaveValue(q);
  await expect(code).toHaveValue(identifier);

  await name.fill("other");
  await code.fill("123");
  await search.click();
  await expect(
    main(page).getByText(text("asset_catalog.no_matches")),
  ).toBeVisible();
  await page.goBack();
  await expect(link(page, SHARE.name)).toBeVisible();
  await expect(name).toHaveValue(q);
  await expect(code).toHaveValue(identifier);
  expect(
    api
      .requests(person.subject)
      .filter(({ call, query }) => call === LIST && query.class === undefined)
      .map(({ query }) => query),
  ).toEqual([
    {},
    { q, identifier },
    { q: "other", identifier: "123" },
    { q, identifier },
  ]);
  await checkScreen(page);
});

test("editing an identifier after adding a trailing space preserves a concurrent rename", async ({
  page,
  context,
  api,
  person,
}) => {
  editLedger(api, person);
  const updated = "Updated elsewhere";
  const changedIsin = "US0000000009";
  await open(page, EDIT);
  await nameField(page).fill(SHARE.name + " ");

  const other = await context.newPage();
  try {
    await open(other, EDIT);
    await nameField(other).fill(updated);
    await save(other).click();
    await expect(heading(other)).toHaveText(updated);
  } finally {
    await other.close();
  }

  await row(page, 1).getByLabel(text("asset_catalog.isin")).fill(changedIsin);
  await save(page).click();
  await expect(heading(page)).toHaveText(updated);
  await expect(
    main(page).getByText(changedIsin, { exact: true }),
  ).toBeVisible();
  expect(bodies(api, person, PATCH)).toEqual([
    { name: updated },
    { identifiers: [{ scheme: "isin", value: changedIsin }] },
  ] satisfies AssetChanges[]);
});

test("primary recovery after a lost registration returns the confirmed asset to the transfer draft", async ({
  page,
  api,
  person,
}) => {
  const { mine } = catalog(api, person);
  await open(page, TRANSFER);
  await field(page, text("entry.from_account")).selectOption(ACCOUNT.brokerC);
  await field(page, text("entry.what")).selectOption(ASSET.share);
  await field(page, text("entry.amount")).fill("6.125");
  await field(page, text("entry.sent_on")).fill("2026-10-28");

  await link(page, text("asset_catalog.add")).click();
  await startAsset(page, COIN);
  const contract = await addIdentifier(page, 1, "contract");
  await contract.getByLabel(text("asset_catalog.contract")).fill(ADDRESS);
  await contract.getByLabel(text("asset_catalog.network")).fill("example");

  api.closeAfterRequest(POST);
  mine.assets.push(COIN);
  await save(page).click();

  await expect(current(page).getByText(text("form.is_there"))).toBeVisible();
  await checkScreen(page, { refused: 502 });

  await button(page, text("form.go_back")).click();
  await expect(page).toHaveURL(TRANSFER);
  await expect(field(page, text("entry.what"))).toHaveValue(COIN.id);
  await expect(field(page, text("entry.from_account"))).toHaveValue(
    ACCOUNT.brokerC,
  );
  await expect(field(page, text("entry.amount"))).toHaveValue("6.125");
  await expect(field(page, text("entry.sent_on"))).toHaveValue("2026-10-28");

  await page.reload();
  await untilHydrated(page);
  await expect(field(page, text("entry.what"))).toHaveValue(COIN.id);
  await expect(field(page, text("entry.from_account"))).toHaveValue(
    ACCOUNT.brokerC,
  );
  await expect(field(page, text("entry.amount"))).toHaveValue("6.125");
  await expect(field(page, text("entry.sent_on"))).toHaveValue("2026-10-28");
  expect(bodies(api, person, POST)).toHaveLength(1);
  expect(bodies(api, person, "POST /operations")).toEqual([]);
});
