import { expect, type Page } from "@playwright/test";

import type {
  Institution,
  InstitutionChanges,
  NewInstitution,
} from "../../app/contract/api";
import { reasonText } from "../../app/text/codes";
import { text } from "../../app/text/text";
import {
  COUNTRIES,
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

const POST = "POST /institutions";
const PATCH = "PATCH /institutions/{institution_id}";
const LIST = "/settings?on=2026-10-31";
const NEW = "/institutions/new?return_to=%2Fsettings&on=2026-10-31";
/** Bank A of the made-up portfolio. */
const BANK_A = id(1);
const EDIT = `/institutions/${BANK_A}?return_to=%2Fsettings&on=2026-10-31`;

const heading = (page: Page) => page.getByRole("heading", { level: 1 });
const main = (page: Page) => page.getByRole("main");
const button = (page: Page, name: string) =>
  main(page).getByRole("button", { name, exact: true });
const link = (page: Page, name: string) =>
  page.getByRole("link", { name, exact: true });

const name = (page: Page) =>
  main(page).getByRole("textbox", { name: text("institution.name") });
const type = (page: Page) =>
  main(page).getByRole("combobox", { name: text("institution.type") });
const country = (page: Page) =>
  main(page).getByRole("combobox", { name: text("institution.country") });
const save = (page: Page) => button(page, text("form.save"));
const saveAgain = (page: Page) => button(page, text("form.save_again"));
const discard = (page: Page) => button(page, text("form.discard"));
const goBack = (page: Page) => button(page, text("form.go_back"));
const current = (page: Page) =>
  page.getByRole("region", { name: text("form.current") });

async function fill(page: Page): Promise<void> {
  await name(page).fill("Bank F");
  await type(page).selectOption("bank");
  await country(page).selectOption("GE");
}

const MADE: NewInstitution = { name: "Bank F", type: "bank", country: "GE" };
const made = (): Institution => ({ id: id(70), ...MADE });

/** The made-up portfolio, whose institutions can be made and changed. */
function ledger(
  api: StandInApi,
  person: Person,
  mine: Portfolio = portfolio(),
): Portfolio {
  holds(api, person, mine);
  const as = api.for(person.subject);
  let count = 0;
  as.answers(POST, ({ body }) => {
    // The stand-in has held it against the contract.
    const one = { id: id(70 + count++), ...(body as NewInstitution) };
    mine.institutions.push(one);
    return one;
  });
  as.answers(PATCH, ({ path, body }) => {
    const before = mine.institutions.find(
      (it) => it.id === path.institution_id,
    );
    if (before === undefined) throw new Refusal(404, "not_found");
    const changed = { ...before, ...(body as InstitutionChanges) };
    mine.institutions = mine.institutions.map((it) =>
      it === before ? changed : it,
    );
    return changed;
  });
  return mine;
}

const bodies = (api: StandInApi, { subject }: Person, call: string) =>
  api
    .requests(subject)
    .filter((it) => it.call === call)
    .map(({ body }) => body);
const named = (mine: Portfolio, wanted: string) =>
  mine.institutions.filter((it) => it.name === wanted);

test("an institution is made, and the list has it", async ({
  page,
  api,
  person,
}) => {
  const mine = ledger(api, person);
  await open(page, LIST);
  await checkScreen(page);
  await link(page, text("institutions.add")).click();
  await expect(page).toHaveURL(NEW);
  await expect(heading(page)).toHaveText(text("institution.title_new"));
  await checkScreen(page);
  await fill(page);
  await save(page).click();

  await expect(page).toHaveURL(LIST);
  await expect(link(page, "Bank F")).toBeVisible();
  await expect(
    page.getByRole("status").getByText(text("form.saved"), { exact: true }),
  ).toBeVisible();
  expect(bodies(api, person, POST)).toEqual([MADE]);
  expect(named(mine, "Bank F")).toHaveLength(1);
});

test("every country can be chosen", async ({ page, api, person }) => {
  ledger(api, person);
  await open(page, NEW);
  const names = COUNTRIES.map((it) => it.name).sort((a, b) =>
    a.localeCompare(b, "en"),
  );
  await expect(country(page).getByRole("option")).toHaveText([
    text("institution.choose_country"),
    ...names,
  ]);
  await name(page).fill("Bank F");
  await type(page).selectOption("bank");
  // Nobody has anything there.
  await country(page).selectOption({ label: "Japan" });
  await save(page).click();
  await expect(page).toHaveURL(LIST);
  expect(bodies(api, person, POST)).toEqual([{ ...MADE, country: "JP" }]);
});

test("an institution is renamed, and only the name is sent", async ({
  page,
  api,
  person,
}) => {
  const mine = ledger(api, person);
  const count = mine.institutions.length;
  await open(page, LIST);
  await link(page, "Bank A").click();
  await expect(page).toHaveURL(EDIT);
  await expect(heading(page)).toHaveText(text("institution.title_edit"));
  await expect(name(page)).toHaveValue("Bank A");
  await expect(type(page)).toHaveValue("bank");
  await expect(country(page)).toHaveValue("GE");
  await checkScreen(page);
  await name(page).fill("Bank A Group");
  await save(page).click();

  await expect(page).toHaveURL(LIST);
  await expect(link(page, "Bank A Group")).toBeVisible();
  expect(bodies(api, person, PATCH)).toEqual([{ name: "Bank A Group" }]);
  expect(mine.institutions).toHaveLength(count);
});

test("type and country are sent alone, and without a change nothing is", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, EDIT);
  await save(page).click();
  await expect(page).toHaveURL(LIST);
  expect(bodies(api, person, PATCH)).toEqual([]);

  await open(page, EDIT);
  await type(page).selectOption("other");
  await country(page).selectOption("CA");
  await save(page).click();
  await expect(page).toHaveURL(LIST);
  expect(bodies(api, person, PATCH)).toEqual([
    { type: "other", country: "CA" },
  ]);
});

test("a type that Portled doesn't know is shown as such, and not sent back", async ({
  page,
  api,
  person,
}) => {
  const mine = ledger(api, person);
  const as = api.for(person.subject);
  // What a newer ledger may say isn't in the contract.
  const newer = {
    id: BANK_A,
    name: "Bank A",
    type: "credit_union",
    country: "GE",
  };
  const rest = mine.institutions.filter((it) => it.id !== BANK_A);
  as.sends("GET /institutions", 200, JSON.stringify([newer, ...rest]));
  as.sends("GET /institutions/{institution_id}", 200, JSON.stringify(newer));
  as.sends(PATCH, 200, JSON.stringify({ ...newer, name: "Bank A Group" }));
  await open(page, LIST);
  await expect(main(page)).toContainText(text("institution.type_unknown"));
  await link(page, "Bank A").click();
  await expect(type(page)).toHaveValue("credit_union");
  await name(page).fill("Bank A Group");
  await save(page).click();
  await expect(page).toHaveURL(LIST);
  expect(bodies(api, person, PATCH)).toEqual([{ name: "Bank A Group" }]);
});

test("what is missing sends nothing", async ({ page, api, person }) => {
  ledger(api, person);
  await open(page, NEW);
  await save(page).click();
  for (const field of [name(page), type(page), country(page)])
    await expect(field).toHaveAccessibleDescription(reasonText("missing"));
  await expect(name(page)).toBeFocused();
  expect(bodies(api, person, POST)).toEqual([]);

  await open(page, EDIT);
  await name(page).fill("");
  await save(page).click();
  await expect(name(page)).toHaveAccessibleDescription(reasonText("missing"));
  expect(bodies(api, person, PATCH)).toEqual([]);
});

test("a refusal stands beside its field, and what has none at the top", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  api.for(person.subject).refuses(POST, 422, "validation_error", {
    fields: [
      { path: "country", reason: "unknown_country" },
      { path: "somewhere.else", reason: "missing" },
    ],
  });
  await open(page, NEW);
  await fill(page);
  await save(page).click();

  await expect(country(page)).toBeFocused();
  await expect(country(page)).toHaveAccessibleDescription(
    reasonText("unknown_country"),
  );
  await expect(page.getByRole("alert")).toContainText(
    text("form.labelled", {
      label: text("form.other_path"),
      reason: reasonText("missing"),
    }),
  );
  await expect(name(page)).toHaveValue("Bank F");
  await checkScreen(page, { refused: 422 });
});

for (const { status, reason, title } of [
  { status: 403, reason: "access_denied", title: text("access.none") },
  { status: 404, reason: "not_found", title: text("error.not_found") },
] as const)
  test(`a ${status} is a page, and the text stays without its mark`, async ({
    page,
    api,
    person,
  }) => {
    ledger(api, person);
    api.for(person.subject).refuses(PATCH, status, reason);
    await open(page, EDIT);
    await name(page).fill("Bank A Group");
    await save(page).click();
    await expect(heading(page)).toHaveText(title);

    ledger(api, person);
    await open(page, EDIT);
    await expect(name(page)).toHaveValue("Bank A Group");
    await expect(current(page)).toHaveCount(0);
    await expect(save(page)).toBeEnabled();
  });

test("if the ledger can't be reached, nothing was saved", async ({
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
  expect(named(mine, "Bank F")).toHaveLength(1);
});

test("a double click makes one institution, and a reload and the back button none", async ({
  page,
  api,
  person,
}) => {
  const mine = ledger(api, person);
  await open(page, LIST);
  await link(page, text("institutions.add")).click();
  await fill(page);
  await save(page).dblclick();
  await expect(page).toHaveURL(LIST);
  await page.reload();
  await untilHydrated(page);
  await page.goBack();
  await expect(heading(page)).toHaveText(text("settings.title"));
  expect(bodies(api, person, POST)).toHaveLength(1);
  expect(named(mine, "Bank F")).toHaveLength(1);
});

for (const isThere of [true, false]) {
  const fate = isThere ? "made" : "not made";

  test(`the answer is lost, and the institution was ${fate}`, async ({
    page,
    api,
    person,
  }) => {
    const mine = ledger(api, person);
    await open(page, NEW);
    await fill(page);
    api.closeAfterRequest(POST);
    if (isThere) mine.institutions.push(made());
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
    await expect(link(page, "Bank F")).toHaveCount(1);
    expect(named(mine, "Bank F")).toHaveLength(1);
  });

  test(`the page is reloaded while it is being made, and it was ${fate}`, async ({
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
    if (isThere) mine.institutions.push(made());
    await page.reload();
    await untilHydrated(page);

    await expect(current(page)).toContainText(
      text(isThere ? "form.is_there" : "form.not_there"),
    );
    await expect(name(page)).toHaveValue("Bank F");
    expect(bodies(api, person, POST)).toHaveLength(1);
  });

  test(`the answer to a change is lost, and it was ${isThere ? "saved" : "not saved"}`, async ({
    page,
    api,
    person,
  }) => {
    const mine = ledger(api, person);
    await open(page, EDIT);
    await name(page).fill("Bank A Group");
    api.closeAfterRequest(PATCH);
    const [bank] = mine.institutions;
    if (isThere && bank !== undefined)
      mine.institutions[0] = { ...bank, name: "Bank A Group" };
    await save(page).click();

    await expect(current(page)).toContainText(
      text(isThere ? "form.is_there" : "form.not_there"),
    );
    await expect(goBack(page)).toHaveCount(isThere ? 1 : 0);
    if (isThere) await goBack(page).click();
    else await save(page).click();
    await expect(page).toHaveURL(LIST);
    await expect(link(page, "Bank A Group")).toHaveCount(1);
    expect(bodies(api, person, PATCH)).toEqual(
      Array(isThere ? 1 : 2).fill({ name: "Bank A Group" }),
    );
  });
}

test("after a lost answer, the old name is sent back too", async ({
  page,
  api,
  person,
}) => {
  const mine = ledger(api, person);
  await open(page, EDIT);
  await name(page).fill("Bank A Group");
  api.closeAfterRequest(PATCH);
  const [bank] = mine.institutions;
  if (bank !== undefined)
    mine.institutions[0] = { ...bank, name: "Bank A Group" };
  await save(page).click();
  await expect(current(page)).toContainText(text("form.is_there"));

  await name(page).fill("Bank A");
  await save(page).click();
  await expect(page).toHaveURL(LIST);
  expect(bodies(api, person, PATCH)).toEqual([
    { name: "Bank A Group" },
    { name: "Bank A" },
  ]);
});

test("a double click on a change sends it once", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, EDIT);
  await name(page).fill("Bank A Group");
  await save(page).dblclick();
  await expect(page).toHaveURL(LIST);
  await expect(link(page, "Bank A Group")).toHaveCount(1);
  expect(bodies(api, person, PATCH)).toHaveLength(1);
});

test("the page of a change is reloaded while the save is under way, and nothing is sent by itself", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, EDIT);
  await name(page).fill("Bank A Group");
  const lost = api.hangAfterRequest(PATCH);
  await save(page).click();
  await lost.reached;
  await page.reload();
  await untilHydrated(page);
  await expect(current(page)).toContainText(text("form.not_there"));
  await expect(name(page)).toHaveValue("Bank A Group");
  expect(bodies(api, person, PATCH)).toHaveLength(1);
});

test("if the session is gone when a change is sent, it is shown and not sent", async ({
  page,
  context,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, EDIT);
  await name(page).fill("Bank A Group");
  await context.clearCookies({ name: "portled_ui_session" });
  await save(page).click();
  await expect(current(page)).toContainText(text("form.not_there"));
  await expect(name(page)).toHaveValue("Bank A Group");
  expect(bodies(api, person, PATCH)).toEqual([]);
});

test("a 403 for a new institution is a page", async ({ page, api, person }) => {
  ledger(api, person);
  api.for(person.subject).refuses(POST, 403, "access_denied");
  await open(page, NEW);
  await fill(page);
  await save(page).click();
  await expect(heading(page)).toHaveText(text("access.none"));
});

/** Bank A as somebody else has changed it, somewhere else. */
function changesBankA(mine: Portfolio, changes: InstitutionChanges): void {
  mine.institutions = mine.institutions.map((it) =>
    it.id === BANK_A ? { ...it, ...changes } : it,
  );
}

test("after a restore, a field that wasn't touched shows what is there, and the old value can be chosen again", async ({
  page,
  api,
  person,
}) => {
  const mine = ledger(api, person);
  await open(page, EDIT);
  await name(page).fill("Bank A Group");
  changesBankA(mine, { type: "broker" });
  await page.reload();
  await untilHydrated(page);
  await expect(type(page)).toHaveValue("broker");
  await expect(name(page)).toHaveValue("Bank A Group");

  await type(page).selectOption("other");
  await type(page).selectOption("bank");
  await save(page).click();
  await expect(page).toHaveURL(LIST);
  expect(bodies(api, person, PATCH)).toEqual([
    { name: "Bank A Group", type: "bank" },
  ]);
});

test("after a lost answer, a rename is said to be there with the name alone", async ({
  page,
  api,
  person,
}) => {
  const mine = ledger(api, person);
  await open(page, EDIT);
  await name(page).fill("Bank A Group");
  api.closeAfterRequest(PATCH);
  // The name arrived, and the type was changed somewhere else.
  changesBankA(mine, { name: "Bank A Group", type: "broker" });
  await save(page).click();

  await expect(current(page).getByRole("heading", { level: 3 })).toHaveText(
    text("institution.named", { name: "Bank A Group" }),
  );
  await expect(current(page)).toContainText(text("form.is_there"));
  // Without a reload, and the page was loaded before the type changed.
  await expect(type(page)).toHaveValue("broker");
  await expect(goBack(page)).toBeVisible();
  await saveAgain(page).click();
  await expect(page).toHaveURL(LIST);
  expect(bodies(api, person, PATCH)).toEqual([
    { name: "Bank A Group" },
    { name: "Bank A Group" },
  ]);
});

test("with a lost answer, the old value of a field that nobody changed can be chosen again", async ({
  page,
  api,
  person,
}) => {
  const mine = ledger(api, person);
  await open(page, EDIT);
  await name(page).fill("Bank A Group");
  api.closeAfterRequest(PATCH);
  changesBankA(mine, { type: "broker" });
  await save(page).click();
  await expect(current(page)).toContainText(text("form.not_there"));
  await page.reload();
  await untilHydrated(page);

  await expect(type(page)).toHaveValue("broker");
  await expect(name(page)).toHaveValue("Bank A Group");
  await type(page).selectOption("other");
  await type(page).selectOption("bank");
  await save(page).click();
  await expect(page).toHaveURL(LIST);
  expect(bodies(api, person, PATCH)).toEqual([
    { name: "Bank A Group" },
    { name: "Bank A Group", type: "bank" },
  ]);
});

test("after a lost answer, a type that Portled doesn't know is shown if the look-up finds it", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, EDIT);
  await name(page).fill("Bank A Group");
  api.closeAfterRequest(PATCH);
  // What a newer ledger may say isn't in the contract.
  const newer = {
    id: BANK_A,
    name: "Bank A",
    type: "credit_union",
    country: "GE",
  };
  api
    .for(person.subject)
    .sends("GET /institutions/{institution_id}", 200, JSON.stringify(newer));
  await save(page).click();
  await expect(type(page)).toHaveValue("credit_union");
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
  api.for(person.subject).sends("GET /institutions", 500, "{}");
  await save(page).click();

  await expect(page.getByRole("alert")).toContainText(text("form.not_asked"));
  await expect(save(page)).toBeDisabled();
  await expect(discard(page)).toBeDisabled();
  ledger(api, person, mine);
  await button(page, text("form.look_again")).click();
  await expect(current(page)).toContainText(text("form.not_there"));
  await expect(save(page)).toBeEnabled();
  expect(bodies(api, person, POST)).toHaveLength(1);
});

test("if the session is gone, the text and the list are there, and nothing was sent", async ({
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
  await expect(name(page)).toHaveValue("Bank F");
  expect(bodies(api, person, POST)).toEqual([]);
});

test("the server is killed while it is being made", async ({ page, api }) => {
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
    mine.institutions.push(made());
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

test("a reload keeps what was typed, and Discard goes back without it", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, NEW);
  await fill(page);
  await page.reload();
  await untilHydrated(page);
  await expect(name(page)).toHaveValue("Bank F");
  await expect(country(page)).toHaveValue("GE");
  await discard(page).click();
  await expect(page).toHaveURL(LIST);
  await open(page, NEW);
  await expect(name(page)).toHaveValue("");
  expect(bodies(api, person, POST)).toEqual([]);
});

test("an address that names no institution of this person is no page", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  for (const path of ["/institutions/1", `/institutions/${id(99)}`]) {
    const response = await open(page, path);
    expect(response?.status()).toBe(404);
    await expect(heading(page)).toHaveText(text("error.not_found"));
  }
});

test("a long name, also one from right to left, wraps", async ({
  page,
  api,
  person,
}) => {
  const long = `שלום ${"Example_".repeat(20)}`;
  const mine = portfolio();
  mine.institutions = mine.institutions.map((it) =>
    it.id === BANK_A ? { ...it, name: long } : it,
  );
  ledger(api, person, mine);
  await open(page, LIST);
  await expect(link(page, long)).toBeVisible();
  await checkScreen(page);
  await link(page, long).click();
  await expect(name(page)).toHaveValue(long);
  await checkScreen(page);
});
