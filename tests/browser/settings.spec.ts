import { expect, type Page } from "@playwright/test";

import type { SettingsChanges } from "../../app/contract/api";
import { reasonText } from "../../app/text/codes";
import { text } from "../../app/text/text";
import { holds, type Portfolio, portfolio } from "../support/portfolio";
import type { StandInApi } from "../support/stand-in-api";
import type { Person } from "../support/visitor";
import { ownServer } from "./own-server";
import { checkScreen, open, untilHydrated } from "./screen";
import { test } from "./test";

const PATCH = "PATCH /settings";
const START = "/?on=2026-10-31";
const FORM = "/settings?on=2026-10-31";

const heading = (page: Page) => page.getByRole("heading", { level: 1 });
const main = (page: Page) => page.getByRole("main");
const button = (page: Page, name: string) =>
  main(page).getByRole("button", { name, exact: true });
const link = (page: Page, name: string) =>
  page.getByRole("link", { name, exact: true });

const currency = (page: Page) =>
  main(page).getByRole("combobox", { name: text("settings.currency") });
const consent = (page: Page) =>
  main(page).getByRole("checkbox", { name: text("settings.consent") });
const save = (page: Page) => button(page, text("form.save"));
const saveAgain = (page: Page) => button(page, text("form.save_again"));
const discard = (page: Page) => button(page, text("form.discard"));
const goBack = (page: Page) => button(page, text("form.go_back"));
const current = (page: Page) =>
  page.getByRole("region", { name: text("form.current") });
const total = (page: Page, code: string) =>
  main(page).getByText(
    text("assets.total_partial", { amount: "19,859.07", currency: code }),
  );

/** The made-up portfolio, whose settings take what is sent. */
function ledger(
  api: StandInApi,
  person: Person,
  mine: Portfolio = portfolio(),
): Portfolio {
  holds(api, person, mine);
  api.for(person.subject).answers(PATCH, ({ body }) => {
    // The stand-in has held it against the contract.
    mine.settings = { ...mine.settings, ...(body as SettingsChanges) };
    return mine.settings;
  });
  return mine;
}

const sentBy = (api: StandInApi, { subject }: Person) =>
  api
    .requests(subject)
    .filter(({ call }) => call === PATCH)
    .map(({ body }) => body);

test("shows the display currency and the consent with what it means, and no other setting", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, START);
  await page
    .getByRole("navigation", { name: text("frame.screens") })
    .getByRole("link", { name: text("settings.title") })
    .click();

  await expect(page).toHaveURL(FORM);
  await expect(heading(page)).toHaveText(text("settings.title"));
  await expect(page).toHaveTitle(
    text("page.title", { page: text("settings.title") }),
  );
  await expect(currency(page)).toHaveValue("USD");
  await expect(consent(page)).not.toBeChecked();
  await expect(consent(page)).toHaveAccessibleDescription(
    text("consent.meaning"),
  );
  await expect(main(page).getByRole("combobox")).toHaveCount(1);
  await expect(main(page).getByRole("checkbox")).toHaveCount(1);
  await expect(main(page).getByRole("textbox")).toHaveCount(0);
  await checkScreen(page);
});

test("another display currency changes the screens that name none, and leaves one that does", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, START);
  await expect(total(page, "USD")).toBeVisible();
  await open(page, FORM);
  await currency(page).selectOption("GEL");
  await save(page).click();

  await expect(page).toHaveURL(START);
  await expect(total(page, "GEL")).toBeVisible();
  await expect(
    page.getByRole("status").getByText(text("form.saved"), { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("combobox", { name: text("view.currency") }),
  ).toHaveValue("GEL");
  expect(sentBy(api, person)).toEqual([{ display_currency: "GEL" }]);

  await open(page, `${START}&in=USD`);
  await expect(total(page, "USD")).toBeVisible();
  await open(page, `${FORM}&in=USD`);
  await expect(currency(page)).toHaveValue("GEL");
  await currency(page).selectOption("RUB");
  await save(page).click();
  await expect(page).toHaveURL(`${START}&in=USD`);
  await expect(total(page, "USD")).toBeVisible();
});

test("the consent is sent alone, as a yes and as a no", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, FORM);
  await consent(page).check();
  await save(page).click();
  await expect(page).toHaveURL(START);

  await open(page, FORM);
  await expect(consent(page)).toBeChecked();
  // By the keyboard, as a native switch takes it.
  await consent(page).press("Space");
  await save(page).click();
  await expect(page).toHaveURL(START);
  expect(sentBy(api, person)).toEqual([
    { allow_cloud_processing: true },
    { allow_cloud_processing: false },
  ]);
});

test("only what was changed here is sent, also if the ledger has changed meanwhile", async ({
  page,
  api,
  person,
}) => {
  const mine = ledger(api, person);
  await open(page, FORM);
  await consent(page).check();
  // In another tab, or on another device.
  mine.settings = { ...mine.settings, display_currency: "RUB" };
  await page.reload();
  await untilHydrated(page);
  await expect(consent(page)).toBeChecked();
  await expect(page.getByText(text("form.restored"))).toBeVisible();
  // Nobody has touched it, so it is what the ledger has now.
  await expect(currency(page)).toHaveValue("RUB");
  await save(page).click();

  await expect(page).toHaveURL(START);
  expect(sentBy(api, person)).toEqual([{ allow_cloud_processing: true }]);
});

test("after a restore, what was there before can be chosen again, and is sent", async ({
  page,
  api,
  person,
}) => {
  const mine = ledger(api, person);
  await open(page, FORM);
  await consent(page).check();
  mine.settings = { ...mine.settings, display_currency: "RUB" };
  await page.reload();
  await untilHydrated(page);
  await currency(page).selectOption("GEL");
  await currency(page).selectOption("USD");
  await save(page).click();

  await expect(page).toHaveURL(START);
  expect(sentBy(api, person)).toEqual([
    { display_currency: "USD", allow_cloud_processing: true },
  ]);
});

/** What a marked version says that it is, over whether the ledger has it. */
const headingOfVersion = (page: Page) =>
  current(page).getByRole("heading", { level: 3 });

test("after a lost answer, only what was sent is said to be there", async ({
  page,
  api,
  person,
}) => {
  const mine = ledger(api, person);
  await open(page, FORM);
  await consent(page).check();
  api.closeAfterRequest(PATCH);
  // The consent arrived, and the currency was changed somewhere else.
  mine.settings = {
    ...mine.settings,
    display_currency: "RUB",
    allow_cloud_processing: true,
  };
  await save(page).click();

  await expect(headingOfVersion(page)).toHaveText(
    text("settings.consent_allowed"),
  );
  await expect(current(page)).toContainText(text("form.is_there"));
  // Without a reload, and the page was loaded before the currency changed.
  await expect(currency(page)).toHaveValue("RUB");
  await expect(goBack(page)).toBeVisible();
  await currency(page).press("Enter");
  await saveAgain(page).click();
  await expect(page).toHaveURL(START);
  expect(sentBy(api, person)).toEqual([
    { allow_cloud_processing: true },
    { allow_cloud_processing: true },
  ]);
});

test("with a lost answer, the old value of a field that nobody changed can be chosen again", async ({
  page,
  api,
  person,
}) => {
  const mine = ledger(api, person);
  await open(page, FORM);
  await consent(page).check();
  api.closeAfterRequest(PATCH);
  mine.settings = { ...mine.settings, display_currency: "RUB" };
  await save(page).click();
  await expect(current(page)).toContainText(text("form.not_there"));
  await page.reload();
  await untilHydrated(page);

  await expect(currency(page)).toHaveValue("RUB");
  // What the lost save has sent stays.
  await expect(consent(page)).toBeChecked();
  await currency(page).selectOption("GEL");
  await currency(page).selectOption("USD");
  api.closeAfterRequest(PATCH);
  await save(page).click();

  // Each version says what it has sent, also after another reload.
  const sent = [
    text("settings.consent_allowed"),
    text("settings.sentence", {
      currency: "USD",
      consent: text("settings.consent_allowed"),
    }),
  ];
  await expect(headingOfVersion(page)).toHaveText(sent);
  await page.reload();
  await untilHydrated(page);
  await expect(headingOfVersion(page)).toHaveText(sent);
  await expect(currency(page)).toHaveValue("USD");
  expect(sentBy(api, person)).toEqual([
    { allow_cloud_processing: true },
    { display_currency: "USD", allow_cloud_processing: true },
  ]);
});

test("a save of nothing that never got through claims nothing", async ({
  page,
  context,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, FORM);
  await context.clearCookies({ name: "portled_ui_session" });
  await save(page).click();

  await expect(headingOfVersion(page)).toHaveText(text("form.unchanged"));
  await expect(current(page)).not.toContainText(text("form.is_there"));
  await expect(current(page)).not.toContainText(text("form.not_there"));
  await expect(goBack(page)).toHaveCount(0);
  await save(page).click();
  await expect(page).toHaveURL(START);
  expect(sentBy(api, person)).toEqual([]);
});

test("if nothing was changed, nothing is sent", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, FORM);
  await save(page).click();
  await expect(page).toHaveURL(START);
  expect(sentBy(api, person)).toEqual([]);
});

test("a refusal stands beside its field, and what has none at the top", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  api.for(person.subject).refuses(PATCH, 422, "validation_error", {
    fields: [
      { path: "display_currency", reason: "unknown_currency" },
      { path: "goal_currency", reason: "missing" },
    ],
  });
  await open(page, FORM);
  await currency(page).selectOption("GEL");
  await save(page).click();

  await expect(currency(page)).toBeFocused();
  await expect(currency(page)).toHaveAttribute("aria-invalid", "true");
  await expect(currency(page)).toHaveAccessibleDescription(
    new RegExp(`^${reasonText("unknown_currency")}`),
  );
  await expect(page.getByRole("alert")).toContainText(
    text("form.labelled", {
      label: text("form.other_path"),
      reason: reasonText("missing"),
    }),
  );
  await expect(currency(page)).toHaveValue("GEL");
  await checkScreen(page, { refused: 422 });
});

// The contract has no `404` for the settings.
test("a 403 is a page, and the choice stays without its mark", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  api.for(person.subject).refuses(PATCH, 403, "access_denied");
  await open(page, FORM);
  await currency(page).selectOption("GEL");
  await save(page).click();
  await expect(heading(page)).toHaveText(text("access.none"));

  ledger(api, person);
  await open(page, FORM);
  await expect(currency(page)).toHaveValue("GEL");
  await expect(current(page)).toHaveCount(0);
  await expect(save(page)).toBeEnabled();
});

test("if the ledger can't be reached, nothing was saved", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, FORM);
  await currency(page).selectOption("GEL");
  await api.refuseConnections();
  await save(page).click();
  await expect(page.getByRole("alert")).toHaveText(text("form.unreachable"));
  await api.acceptConnections();
  await save(page).click();
  await expect(page).toHaveURL(START);
  expect(sentBy(api, person)).toEqual([{ display_currency: "GEL" }]);
});

for (const isThere of [true, false])
  test(`the answer is lost, and the settings were ${isThere ? "saved" : "not saved"}`, async ({
    page,
    api,
    person,
  }) => {
    const mine = ledger(api, person);
    await open(page, FORM);
    await currency(page).selectOption("GEL");
    api.closeAfterRequest(PATCH);
    if (isThere) mine.settings = { ...mine.settings, display_currency: "GEL" };
    await save(page).click();

    await expect(page.getByRole("alert")).toContainText(text("form.unknown"));
    await expect(current(page)).toContainText(
      text(isThere ? "form.is_there" : "form.not_there"),
    );
    await expect(goBack(page)).toHaveCount(isThere ? 1 : 0);
    await expect(isThere ? saveAgain(page) : save(page)).toBeEnabled();
    expect(sentBy(api, person)).toHaveLength(1);
    await checkScreen(page, { refused: 502 });

    if (isThere) await goBack(page).click();
    else await save(page).click();
    await expect(page).toHaveURL(START);
    expect(sentBy(api, person)).toEqual(
      Array(isThere ? 1 : 2).fill({ display_currency: "GEL" }),
    );
  });

test("after a lost answer, going back to what was there is sent too", async ({
  page,
  api,
  person,
}) => {
  const mine = ledger(api, person);
  await open(page, FORM);
  await currency(page).selectOption("GEL");
  api.closeAfterRequest(PATCH);
  mine.settings = { ...mine.settings, display_currency: "GEL" };
  await save(page).click();
  await expect(current(page)).toContainText(text("form.is_there"));

  await currency(page).selectOption("USD");
  await save(page).click();
  await expect(page).toHaveURL(START);
  expect(sentBy(api, person)).toEqual([
    { display_currency: "GEL" },
    { display_currency: "USD" },
  ]);
});

test("if the ledger can't be asked either, only another look is offered", async ({
  page,
  api,
  person,
}) => {
  const mine = ledger(api, person);
  await open(page, FORM);
  await currency(page).selectOption("GEL");
  api.closeAfterRequest(PATCH);
  api.for(person.subject).sends("GET /settings", 500, "{}");
  await save(page).click();

  await expect(page.getByRole("alert")).toContainText(text("form.not_asked"));
  await expect(save(page)).toBeDisabled();
  await expect(discard(page)).toBeDisabled();
  ledger(api, person, mine);
  await button(page, text("form.look_again")).click();
  await expect(current(page)).toContainText(text("form.not_there"));
  await expect(save(page)).toBeEnabled();
  expect(sentBy(api, person)).toHaveLength(1);
});

test("if the session is gone, the choice and the settings are there, and nothing was sent", async ({
  page,
  context,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, FORM);
  await currency(page).selectOption("GEL");
  await context.clearCookies({ name: "portled_ui_session" });
  await save(page).click();

  await expect(page.getByText(text("form.restored"))).toBeVisible();
  await expect(current(page)).toContainText(text("form.not_there"));
  await expect(currency(page)).toHaveValue("GEL");
  expect(sentBy(api, person)).toEqual([]);
});

test("a double click sends one change, and a reload and the back button none", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, START);
  await open(page, FORM);
  await currency(page).selectOption("GEL");
  await save(page).dblclick();
  await expect(page).toHaveURL(START);
  await page.reload();
  await untilHydrated(page);
  await page.goBack();
  await expect(heading(page)).toHaveText(text("assets.title"));
  expect(sentBy(api, person)).toHaveLength(1);
});

test("a reload keeps what was chosen, and Discard goes back without it", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, FORM);
  await currency(page).selectOption("GEL");
  await consent(page).check();
  await page.reload();
  await untilHydrated(page);
  await expect(currency(page)).toHaveValue("GEL");
  await expect(consent(page)).toBeChecked();
  await discard(page).click();
  await expect(page).toHaveURL(START);
  await open(page, FORM);
  await expect(currency(page)).toHaveValue("USD");
  await expect(consent(page)).not.toBeChecked();
  expect(sentBy(api, person)).toEqual([]);
});

for (const isThere of [true, false])
  test(`the page is reloaded while the save is under way, and it was ${isThere ? "saved" : "not saved"}`, async ({
    page,
    api,
    person,
  }) => {
    const mine = ledger(api, person);
    await open(page, FORM);
    await consent(page).check();
    const lost = api.hangAfterRequest(PATCH);
    await save(page).click();
    await lost.reached;
    if (isThere)
      mine.settings = { ...mine.settings, allow_cloud_processing: true };
    await page.reload();
    await untilHydrated(page);

    await expect(current(page)).toContainText(
      text(isThere ? "form.is_there" : "form.not_there"),
    );
    await expect(consent(page)).toBeChecked();
    expect(sentBy(api, person)).toHaveLength(1);
  });

test("the server is killed while the save is under way", async ({
  page,
  api,
}) => {
  const own = await ownServer(api);
  try {
    const { person } = own;
    ledger(api, person);
    await open(page, own.publicUrl + FORM);
    await currency(page).selectOption("GEL");
    const lost = api.hangAfterRequest(PATCH);
    await save(page).click();
    await lost.reached;
    const start = await own.restarts();
    await expect(heading(page)).toHaveText(text("error.general"));
    await start();
    await link(page, text("action.try_again")).click();

    await expect(current(page)).toContainText(text("form.not_there"));
    await expect(currency(page)).toHaveValue("GEL");
    expect(sentBy(api, person)).toHaveLength(1);
  } finally {
    await own.stop();
  }
});
