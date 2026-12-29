// An entry is recorded once, whatever happens to the connection (ADR-0008). The stand-in keeps keys as portled-api does,
// so "recorded" is what it has, and a lost answer is one whose body never comes whole.

import { expect, type Page, type Request } from "@playwright/test";

import { DRAFT_PREFIX } from "../../app/forms/drafts";
import type { Values, Version } from "../../app/forms/values";
import { reasonText } from "../../app/text/codes";
import { text } from "../../app/text/text";
import { type CashRequest, keeps, madeId } from "../support/operations";
import {
  ACCOUNT,
  amount,
  ASSET,
  day,
  holds,
  portfolio,
} from "../support/portfolio";
import { Refusal, type StandInApi } from "../support/stand-in-api";
import { newPerson, type Person } from "../support/visitor";
import { ownServer } from "./own-server";
import { checkScreen, listen, open, untilHydrated } from "./screen";
import { test } from "./test";

const POST = "POST /operations";
const FORM = "/operations/new/cash_in";
const START = `${FORM}?on=2026-10-31`;
const DONE = `/operations/${madeId()}?on=2026-10-31`;
const PLACE = text("holding.account", {
  institution: "Bank A",
  account: "Current",
});

const BODY = {
  type: "cash_in",
  account_id: ACCOUNT.current,
  currency: "GEL",
  quantity: "1300.00",
  booked_on: "2026-10-31",
} as const;
const CHANGED = { ...BODY, quantity: "1350.00" } as const;

const main = (page: Page) => page.getByRole("main");
const button = (page: Page, name: string) =>
  main(page).getByRole("button", { name, exact: true });
const save = (page: Page) => button(page, text("form.save"));
const addAnother = (page: Page) => button(page, text("form.save_and_add"));
const tryAgain = (page: Page) => button(page, text("action.try_again"));
const discard = (page: Page) => button(page, text("form.discard"));
const goTo = (page: Page) => button(page, text("form.go_to_operation"));
const kind = (page: Page, name: "entry.cash_in" | "entry.cash_out") =>
  main(page).getByRole("radio", { name: text(name), exact: true });
/** Its words lie above the radio button, and a person clicks them. */
async function choose(
  page: Page,
  name: "entry.cash_in" | "entry.cash_out",
): Promise<void> {
  await main(page).getByText(text(name), { exact: true }).click();
  await expect(kind(page, name)).toBeChecked();
}
const account = (page: Page) =>
  main(page).getByRole("combobox", {
    name: text("entry.account"),
    exact: true,
  });
const what = (page: Page) =>
  main(page).getByRole("combobox", { name: text("entry.what"), exact: true });
const quantity = (page: Page) =>
  main(page).getByRole("textbox", { name: text("entry.amount"), exact: true });
const onDay = (page: Page) =>
  main(page).getByLabel(text("entry.day"), { exact: true });
const alert = (page: Page) => main(page).getByRole("alert");
const note = (page: Page, words: string) =>
  page.getByRole("status").getByText(words, { exact: true });
const saved = (page: Page) =>
  main(page).getByRole("region", {
    name: text("form.saved_version"),
    exact: true,
  });
const heading = (page: Page) => page.getByRole("heading", { level: 1 });
const operationTitle = (on = "31 Oct 2026") =>
  text("operation.named", { type: text("operation.cash_in"), day: on });
const sentence = (shown: string) =>
  text("entry.sentence_in", {
    amount: shown,
    unit: "GEL",
    place: PLACE,
    day: "31 Oct 2026",
  });

async function type(page: Page, typed = "1300.00"): Promise<void> {
  await account(page).selectOption(ACCOUNT.current);
  await what(page).selectOption("GEL");
  await quantity(page).fill(typed);
}

function ledger(api: StandInApi, person: Person) {
  const mine = portfolio();
  holds(api, person, mine);
  const keeping = keeps(api, person, mine);
  return { mine, keeping };
}

const requestsOf = (api: StandInApi, { subject }: Person) =>
  api.requests(subject).filter(({ call }) => call === POST);
const sentBy = (api: StandInApi, person: Person) =>
  requestsOf(api, person).map(({ body }) => body);
const keysOf = (api: StandInApi, person: Person) =>
  requestsOf(api, person).map(({ headers }) => headers["idempotency-key"]);
/** That each request had the same key, which is a UUID. */
function oneKey(api: StandInApi, person: Person): void {
  const keys = keysOf(api, person);
  expect(new Set(keys).size).toBe(1);
  expect(keys[0]).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
}

interface Stored {
  values: Values;
  marked: Version[];
  key: string;
}
const draftOf = (
  page: Page,
  { id: person }: Person,
  path = FORM,
): Promise<Stored | null> =>
  page.evaluate(
    (key) => JSON.parse(sessionStorage.getItem(key) ?? "null") as Stored | null,
    `${DRAFT_PREFIX}${person}:${path}`,
  );

/** What the ledger records, and nobody hears of. */
async function losesAnswer(page: Page, api: StandInApi): Promise<void> {
  const lost = api.cutBody(POST);
  await save(page).click();
  await lost.reached;
  await expect(alert(page)).toContainText(text("form.unknown"));
}

/** What never reaches the books, though nobody knows that. */
async function losesRequest(page: Page, api: StandInApi): Promise<void> {
  const lost = api.closeAfterRequest(POST);
  await save(page).click();
  await lost.reached;
  await expect(alert(page)).toContainText(text("form.unknown"));
}

/** The screen of an earlier version that was saved, beside what was typed since. */
async function showsSaved(page: Page, shown: string, typed: string) {
  await expect(alert(page)).toContainText(text("form.saved_before"));
  await expect(saved(page)).toContainText(sentence(shown));
  await expect(quantity(page)).toHaveValue(typed);
  await expect(quantity(page)).not.toHaveAttribute("aria-invalid", "true");
  await expect(save(page)).toHaveCount(0);
  await expect(addAnother(page)).toHaveCount(0);
  await expect(goTo(page)).toBeVisible();
  await expect(discard(page)).toBeEnabled();
  // Locked: what is typed now would be nowhere.
  await quantity(page).press("9");
  await expect(quantity(page)).toHaveValue(typed);
}

test("a double click sends one request with one key, and so does one click on each button", async ({
  page,
  api,
  person,
}) => {
  const { keeping } = ledger(api, person);
  await open(page, START);
  await type(page);
  let held = api.holdBody(POST);
  await save(page).dblclick();
  await held.reached;
  await quantity(page).press("Enter");
  held.release();
  await expect(page).toHaveURL(DONE);
  await expect(heading(page)).toHaveText(operationTitle());
  expect(sentBy(api, person)).toEqual([BODY]);
  oneKey(api, person);

  await open(page, START);
  await type(page);
  held = api.holdBody(POST);
  await save(page).click();
  await held.reached;
  await addAnother(page).click();
  held.release();
  await expect(page).toHaveURL(`/operations/${madeId(1)}?on=2026-10-31`);
  expect(keeping.recorded).toHaveLength(2);
  expect(requestsOf(api, person)).toHaveLength(2);
  // A new form has a new key.
  expect(new Set(keysOf(api, person)).size).toBe(2);
});

test("after a refusal the corrected form is saved with the same key", async ({
  page,
  api,
  person,
}) => {
  const { keeping } = ledger(api, person);
  keeping.refuse = ({ quantity }) => {
    if (quantity === "5")
      throw new Refusal(422, "validation_error", {
        fields: [{ path: "quantity", reason: "not_positive" }],
      });
  };
  await open(page, START);
  await type(page, "5");
  await save(page).click();
  await expect(quantity(page)).toHaveAccessibleDescription(
    new RegExp(reasonText("not_positive")),
  );
  await expect(quantity(page)).toBeFocused();
  expect((await draftOf(page, person))?.marked).toEqual([]);

  await quantity(page).fill("1300.00");
  await save(page).click();
  await expect(page).toHaveURL(DONE);
  expect(sentBy(api, person)).toEqual([{ ...BODY, quantity: "5" }, BODY]);
  oneKey(api, person);
  expect(await draftOf(page, person)).toBeNull();
});

test("the answer is lost, sent again unchanged: the same key and body, the operation and one entry", async ({
  page,
  api,
  person,
}) => {
  const { keeping } = ledger(api, person);
  await open(page, START);
  await type(page);
  await losesAnswer(page, api);
  await expect(alert(page)).toContainText(text("form.again_safe"));
  await expect(quantity(page)).toBeEditable();
  await checkScreen(page, { refused: 502 });

  await save(page).click();
  await expect(page).toHaveURL(DONE);
  await expect(heading(page)).toHaveText(operationTitle());
  await expect(note(page, text("form.saved"))).toBeVisible();
  expect(sentBy(api, person)).toEqual([BODY, BODY]);
  oneKey(api, person);
  expect(keeping.recorded).toHaveLength(1);
});

test("the answer is lost, the amount changed: the changed content, then the first, and both are on the screen", async ({
  page,
  api,
  person,
}) => {
  const { keeping } = ledger(api, person);
  await open(page, START);
  await type(page);
  await losesAnswer(page, api);
  await quantity(page).fill("1350.00");
  await save(page).click();

  await expect(page.locator(":focus")).toContainText(text("form.saved_before"));
  await showsSaved(page, "1,300.00", "1350.00");
  expect(sentBy(api, person)).toEqual([BODY, CHANGED, BODY]);
  oneKey(api, person);
  expect(keeping.recorded).toHaveLength(1);
  await checkScreen(page, { refused: [502, 409] });

  await page.reload();
  await untilHydrated(page);
  await showsSaved(page, "1,300.00", "1350.00");
  expect(sentBy(api, person)).toEqual([BODY, CHANGED, BODY, CHANGED, BODY]);
  oneKey(api, person);

  await goTo(page).click();
  await expect(page).toHaveURL(DONE);
  await expect(heading(page)).toHaveText(operationTitle());
  expect(await draftOf(page, person)).toBeNull();
  expect(keeping.recorded).toHaveLength(1);
});

test("two answers lost in a row, and the first was saved", async ({
  page,
  api,
  person,
}) => {
  const { keeping } = ledger(api, person);
  await open(page, START);
  await type(page);
  await losesAnswer(page, api);
  await quantity(page).fill("1350.00");
  await losesRequest(page, api);
  await quantity(page).fill("1400.00");
  await save(page).click();

  await showsSaved(page, "1,300.00", "1400.00");
  // The newest of the others first.
  expect(sentBy(api, person)).toEqual([
    BODY,
    CHANGED,
    { ...BODY, quantity: "1400.00" },
    CHANGED,
    BODY,
  ]);
  oneKey(api, person);
  expect(keeping.recorded).toHaveLength(1);
});

test("two answers lost in a row, and the second was saved", async ({
  page,
  api,
  person,
}) => {
  const { keeping } = ledger(api, person);
  await open(page, START);
  await type(page);
  await losesRequest(page, api);
  await quantity(page).fill("1350.00");
  await losesAnswer(page, api);
  await quantity(page).fill("1400.00");
  await save(page).click();

  await showsSaved(page, "1,350.00", "1400.00");
  expect(sentBy(api, person)).toEqual([
    BODY,
    CHANGED,
    { ...BODY, quantity: "1400.00" },
    CHANGED,
  ]);
  oneKey(api, person);
  expect(keeping.recorded).toHaveLength(1);
});

test("the kind changed after a lost answer keeps the key, and there is one entry", async ({
  page,
  api,
  person,
}) => {
  const { keeping } = ledger(api, person);
  await open(page, START);
  await type(page);
  await losesAnswer(page, api);
  await choose(page, "entry.cash_out");
  await expect(page).toHaveURL(START);
  await expect(quantity(page)).toHaveValue("1300.00");
  await save(page).click();

  await showsSaved(page, "1,300.00", "1300.00");
  await expect(kind(page, "entry.cash_out")).toBeChecked();
  expect(sentBy(api, person)).toEqual([
    BODY,
    { ...BODY, type: "cash_out" },
    BODY,
  ]);
  oneKey(api, person);
  expect(keeping.recorded).toHaveLength(1);
});

/** That the note about a save says which entry it means: it stands above the next one. */
async function saysPreviousWasSaved(page: Page): Promise<void> {
  await expect(note(page, text("form.saved_previous"))).toBeVisible();
  await expect(note(page, text("form.saved"))).toHaveCount(0);
}

/** That the first attempt is still open, whatever the one after it was told. */
async function saysEarlierIsOpen(page: Page): Promise<void> {
  await expect(alert(page)).toContainText(text("form.earlier_unknown"));
  await expect(alert(page)).toContainText(text("form.again_safe"));
  await expect(main(page)).not.toContainText(text("form.unreachable"));
}

test("after a lost answer, a ledger that can't be reached doesn't say that nothing was saved", async ({
  page,
  api,
  person,
}) => {
  const { keeping } = ledger(api, person);
  await open(page, START);
  await type(page);
  await losesAnswer(page, api);
  await api.refuseConnections();
  await save(page).click();

  await expect(alert(page)).toContainText(text("form.ledger_down"));
  await saysEarlierIsOpen(page);
  await expect(quantity(page)).toBeEditable();
  expect((await draftOf(page, person))?.marked).toHaveLength(1);
  await checkScreen(page, { refused: [502, 503] });

  await api.acceptConnections();
  await save(page).click();
  await expect(page).toHaveURL(DONE);
  expect(keeping.recorded).toHaveLength(1);
  oneKey(api, person);
});

test("after a lost answer, a refusal doesn't take back that the outcome isn't known", async ({
  page,
  api,
  person,
}) => {
  const { keeping } = ledger(api, person);
  await open(page, START);
  await type(page);
  await losesAnswer(page, api);
  // A refusal for a field comes before the key is looked at.
  keeping.before = () => {
    throw new Refusal(422, "validation_error", {
      fields: [{ path: "quantity", reason: "scale_exceeded" }],
    });
  };
  await save(page).click();

  await expect(quantity(page)).toHaveAccessibleDescription(
    new RegExp(reasonText("scale_exceeded")),
  );
  await expect(alert(page)).toContainText(reasonText("validation_error"));
  await saysEarlierIsOpen(page);
  expect((await draftOf(page, person))?.marked).toHaveLength(1);

  // Nor does what stops the next one here in the browser.
  await quantity(page).fill("");
  await save(page).click();
  await expect(quantity(page)).toHaveAccessibleDescription(
    new RegExp(text("typed.empty")),
  );
  await saysEarlierIsOpen(page);

  delete keeping.before;
  await quantity(page).fill("1300.00");
  await save(page).click();
  await expect(page).toHaveURL(DONE);
  expect(keeping.recorded).toHaveLength(1);
  oneKey(api, person);
});

test("after a lost answer, another person's sign-in doesn't say that nothing was saved", async ({
  page,
  context,
  api,
  keycloak,
  person,
}) => {
  ledger(api, person);
  await open(page, START);
  await type(page);
  await losesAnswer(page, api);
  const other = newPerson(api);
  ledger(api, other);
  keycloak.signsIn(other);
  await context.clearCookies();
  const tab = await context.newPage();
  listen(tab);
  await open(tab, "/");
  await save(page).click();

  await expect(alert(page)).toHaveText(text("form.other_person_again"));
  expect((await draftOf(page, person))?.marked).toHaveLength(1);
  expect(requestsOf(api, other)).toEqual([]);
});

test("after a lost answer, the same amount written another way counts as saved", async ({
  page,
  api,
  person,
}) => {
  const { keeping } = ledger(api, person);
  await open(page, START);
  await type(page);
  await losesAnswer(page, api);
  // The ledger keeps the zeros of an amount, so to it this is another content.
  await quantity(page).fill("1300");
  await save(page).click();

  await expect(page).toHaveURL(DONE);
  await expect(heading(page)).toHaveText(operationTitle());
  await expect(note(page, text("form.saved"))).toBeVisible();
  expect(sentBy(api, person)).toEqual([
    BODY,
    { ...BODY, quantity: "1300" },
    BODY,
  ]);
  oneKey(api, person);
  expect(keeping.recorded).toHaveLength(1);
  expect(await draftOf(page, person)).toBeNull();
});

/** Whether the ledger had recorded it when the page was lost. */
for (const recorded of [true, false]) {
  const fate = recorded ? "saved" : "not saved";

  test(`a reload during the save finishes it by itself, with it ${fate} before`, async ({
    page,
    api,
    person,
  }) => {
    const { keeping } = ledger(api, person);
    await open(page, START);
    await type(page);
    const held = recorded ? api.holdBody(POST) : null;
    const lost = held ?? api.hangAfterRequest(POST);
    await save(page).click();
    await lost.reached;
    const again = api.holdBody(POST);
    await page.reload();
    await untilHydrated(page);
    await again.reached;

    await expect(note(page, text("form.finishing"))).toBeVisible();
    await expect(page.getByText(text("form.restored"))).toBeVisible();
    await expect(discard(page)).toBeDisabled();
    await quantity(page).press("9");
    await expect(quantity(page)).toHaveValue("1300.00");
    again.release();
    held?.release();

    await expect(page).toHaveURL(DONE);
    await expect(heading(page)).toHaveText(operationTitle());
    await expect(note(page, text("form.finished"))).toBeVisible();
    const [first, second] = sentBy(api, person);
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
    oneKey(api, person);
    expect(keeping.recorded).toHaveLength(1);
    expect(await draftOf(page, person)).toBeNull();
  });

  test(`a restart of the server during the save finishes it, with it ${fate} before`, async ({
    page,
    api,
  }) => {
    const own = await ownServer(api);
    try {
      const { person } = own;
      const { keeping } = ledger(api, person);
      await open(page, own.publicUrl + START);
      await type(page);
      const lost = recorded ? api.holdBody(POST) : api.hangAfterRequest(POST);
      await save(page).click();
      await lost.reached;
      const start = await own.restarts();
      await expect(heading(page)).toHaveText(text("error.general"));
      expect((await draftOf(page, person))?.marked).toHaveLength(1);
      await start();
      await main(page)
        .getByRole("link", { name: text("action.try_again") })
        .click();

      await expect(page).toHaveURL(own.publicUrl + DONE);
      await expect(note(page, text("form.finished"))).toBeVisible();
      const [first, second] = sentBy(api, person);
      expect(JSON.stringify(second)).toBe(JSON.stringify(first));
      expect(sentBy(api, person)).toHaveLength(2);
      oneKey(api, person);
      expect(keeping.recorded).toHaveLength(1);
    } finally {
      await own.stop();
    }
  });
}

test("a reload after an older version was saved shows that one", async ({
  page,
  api,
  person,
}) => {
  const { keeping } = ledger(api, person);
  await open(page, START);
  await type(page);
  await losesAnswer(page, api);
  await quantity(page).fill("1350.00");
  const hung = api.hangAfterRequest(POST);
  await save(page).click();
  await hung.reached;
  await page.reload();
  await untilHydrated(page);

  await showsSaved(page, "1,300.00", "1350.00");
  expect(sentBy(api, person)).toEqual([BODY, CHANGED, CHANGED, BODY]);
  oneKey(api, person);
  expect(keeping.recorded).toHaveLength(1);
});

test("what was typed on after a lost answer stays beside the saved version", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, START);
  await type(page);
  await losesAnswer(page, api);
  await quantity(page).fill("1350.00");
  await page.reload();
  await untilHydrated(page);

  await showsSaved(page, "1,300.00", "1350.00");
  expect(sentBy(api, person)).toEqual([BODY, BODY]);
  expect((await draftOf(page, person))?.marked).toHaveLength(1);
  await discard(page).click();
  await expect(page).toHaveURL("/operations?on=2026-10-31");
  expect(await draftOf(page, person)).toBeNull();
});

test("the session is gone at Save: after the sign-in the form finishes, says so, and there is one entry", async ({
  page,
  context,
  api,
  person,
}) => {
  const { keeping } = ledger(api, person);
  await open(page, START);
  await type(page);
  await context.clearCookies({ name: "portled_ui_session" });
  const held = api.holdBody(POST);
  await save(page).click();
  await held.reached;

  await expect(note(page, text("form.finishing"))).toBeVisible();
  await expect(page).toHaveURL(START);
  held.release();
  await expect(page).toHaveURL(DONE);
  await expect(note(page, text("form.finished"))).toBeVisible();
  expect(sentBy(api, person)).toEqual([BODY]);
  expect(keeping.recorded).toHaveLength(1);
});

test("if the ledger can't be reached while a save is being finished, the mark stays", async ({
  page,
  api,
  person,
}) => {
  const { keeping } = ledger(api, person);
  await open(page, START);
  await type(page);
  await losesAnswer(page, api);

  // The page comes, and then the ledger is gone before the form sends it again.
  const posted: URLSearchParams[] = [];
  let isDown = false;
  await page.route("**/operations/new/**", async (route, request: Request) => {
    if (request.method() === "POST") {
      posted.push(new URLSearchParams(request.postData() ?? ""));
      if (!isDown) {
        isDown = true;
        await api.refuseConnections();
      }
    }
    await route.continue();
  });
  await page.reload();
  await untilHydrated(page);

  await expect(alert(page)).toContainText(text("form.not_finished"));
  await expect(alert(page)).toContainText(text("form.ledger_down"));
  await expect(main(page)).not.toContainText(text("form.unreachable"));
  await expect(save(page)).toHaveCount(0);
  await expect(discard(page)).toHaveCount(0);
  await quantity(page).press("9");
  await expect(quantity(page)).toHaveValue("1300.00");
  expect((await draftOf(page, person))?.marked).toHaveLength(1);
  await checkScreen(page, { refused: [502, 503] });

  const failed = page.waitForResponse(
    (response) => response.request().method() === "POST",
  );
  await tryAgain(page).click();
  await failed;
  await expect(alert(page)).toContainText(text("form.not_finished"));
  await expect(page.locator(":focus")).toContainText(text("form.not_finished"));

  await api.acceptConnections();
  await tryAgain(page).click();
  await expect(page).toHaveURL(DONE);
  await expect(note(page, text("form.finished"))).toBeVisible();
  expect(await draftOf(page, person)).toBeNull();
  expect(sentBy(api, person)).toEqual([BODY, BODY]);
  oneKey(api, person);
  expect(keeping.recorded).toHaveLength(1);
  // Each attempt sent the same version under the same key, with an ID of its own.
  const of = (name: string) => new Set(posted.map((it) => it.get(name)));
  expect(posted).toHaveLength(3);
  expect(of("_key").size).toBe(1);
  expect(of("_version").size).toBe(1);
  expect(of("quantity")).toEqual(new Set(["1300.00"]));
  expect(of("_id").size).toBe(3);
});

test("if none of the sent versions is the saved one, it says so and leads to the account", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, START);
  await type(page);
  await losesRequest(page, api);
  api.for(person.subject).refuses(POST, 409, "idempotency_key_reused");
  await quantity(page).fill("1350.00");
  await save(page).click();

  await expect(alert(page)).toContainText(text("form.saved_before_unknown"));
  await expect(saved(page)).toHaveCount(0);
  await expect(save(page)).toHaveCount(0);
  await expect(quantity(page)).toHaveValue("1350.00");
  expect(sentBy(api, person)).toEqual([BODY, CHANGED, BODY]);
  await button(page, text("form.go_to_newest")).click();
  await expect(page).toHaveURL(`/accounts/${ACCOUNT.current}?on=2026-10-31`);
  expect(await draftOf(page, person)).toBeNull();
});

test("Save and add another keeps the kind, the day and the account, and takes a new key", async ({
  page,
  api,
  person,
}) => {
  const { keeping } = ledger(api, person);
  await open(page, START);
  await choose(page, "entry.cash_out");
  await onDay(page).fill("2026-10-15");
  await type(page, "20");
  await addAnother(page).click();

  await saysPreviousWasSaved(page);
  await expect(quantity(page)).toHaveValue("");
  await expect(what(page)).toHaveValue("");
  await expect(account(page)).toHaveValue(ACCOUNT.current);
  await expect(onDay(page)).toHaveValue("2026-10-15");
  await expect(kind(page, "entry.cash_out")).toBeChecked();
  await expect(page).toHaveURL(START);
  await checkScreen(page);

  // What becomes of the second entry says nothing against the note about the first.
  await what(page).selectOption("GEL");
  await quantity(page).fill("20");
  keeping.refuse = () => {
    throw new Refusal(422, "validation_error", {
      fields: [{ path: "booked_on", reason: "account_closed" }],
    });
  };
  await save(page).click();
  await expect(onDay(page)).toHaveAttribute("aria-invalid", "true");
  await saysPreviousWasSaved(page);

  delete keeping.refuse;
  await losesRequest(page, api);
  await saysPreviousWasSaved(page);

  const held = api.holdBody(POST);
  await page.reload();
  await untilHydrated(page);
  await held.reached;
  await expect(note(page, text("form.finishing"))).toBeVisible();
  await saysPreviousWasSaved(page);
  held.release();

  await expect(page).toHaveURL(`/operations/${madeId(1)}?on=2026-10-31`);
  await expect(note(page, text("form.finished"))).toBeVisible();
  await expect(note(page, text("form.saved_previous"))).toHaveCount(0);
  const expected = {
    ...BODY,
    type: "cash_out",
    quantity: "20",
    booked_on: "2026-10-15",
  };
  // Two equal entries are two, and the second kept its key until it was saved.
  expect(sentBy(api, person)).toEqual([expected, expected, expected, expected]);
  const [first, second, ...rest] = keysOf(api, person);
  expect(second).not.toBe(first);
  expect(rest).toEqual([second, second]);
  expect(keeping.recorded).toHaveLength(2);
});

test("after Save and add another, an entry after the chosen date is named as the one before", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, START);
  await onDay(page).fill("2026-11-05");
  await type(page);
  await addAnother(page).click();

  await expect(
    page.getByRole("status").filter({
      hasText: text("form.not_counted_previous", {
        day: "5 Nov 2026",
        shown: "31 Oct 2026",
      }),
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", {
      name: text("view.show_day", { day: "5 Nov 2026" }),
      exact: true,
    }),
  ).toBeVisible();
});

for (const [status, reason] of [
  [403, "access_denied"],
  [404, "not_found"],
] as const)
  test(`a ${status} is a page, and the form keeps its text and its key without the mark`, async ({
    page,
    api,
    person,
  }) => {
    const { keeping } = ledger(api, person);
    keeping.before = () => {
      throw new Refusal(status, reason);
    };
    await open(page, START);
    await type(page);
    await save(page).click();
    await expect(heading(page)).toHaveText(
      text(status === 403 ? "access.none" : "error.not_found"),
    );
    await expect
      .poll(async () => (await draftOf(page, person))?.marked)
      .toEqual([]);
    const draft = await draftOf(page, person);

    delete keeping.before;
    await open(page, START);
    await expect(quantity(page)).toHaveValue("1300.00");
    await expect(quantity(page)).toBeEditable();
    expect(sentBy(api, person)).toEqual([BODY]);
    await save(page).click();
    await expect(page).toHaveURL(DONE);
    oneKey(api, person);
    expect(keysOf(api, person)[0]).toBe(draft?.key);
  });

const noAccess = () => {
  throw new Refusal(403, "access_denied");
};

test("a 403 while a save is being finished leaves the mark, and the next opening finishes it", async ({
  page,
  api,
  person,
}) => {
  const { keeping } = ledger(api, person);
  await open(page, START);
  await type(page);
  await losesAnswer(page, api);
  keeping.before = noAccess;
  await page.reload();
  await expect(heading(page)).toHaveText(text("access.none"));
  expect((await draftOf(page, person))?.marked).toHaveLength(1);

  delete keeping.before;
  await open(page, START);
  await expect(page).toHaveURL(DONE);
  await expect(note(page, text("form.finished"))).toBeVisible();
  expect(keeping.recorded).toHaveLength(1);
  oneKey(api, person);
});

test("a 403 while the earlier versions are searched leaves the marks too", async ({
  page,
  api,
  person,
}) => {
  const { keeping } = ledger(api, person);
  await open(page, START);
  await type(page);
  await losesAnswer(page, api);
  await quantity(page).fill("1350.00");
  await losesRequest(page, api);
  keeping.before = ({ quantity }: CashRequest) => {
    if (quantity === "1300.00") noAccess();
  };
  await page.reload();
  await expect(heading(page)).toHaveText(text("access.none"));
  expect((await draftOf(page, person))?.marked).toHaveLength(2);

  delete keeping.before;
  await open(page, START);
  await showsSaved(page, "1,300.00", "1350.00");
  expect(keeping.recorded).toHaveLength(1);
  oneKey(api, person);
});

test("a ledger that can't check who asks says nothing about the save before, so the mark stays", async ({
  page,
  api,
  person,
}) => {
  const { keeping } = ledger(api, person);
  await open(page, START);
  await type(page);
  await losesAnswer(page, api);
  keeping.before = () => {
    throw new Refusal(503, "identity_provider_unavailable");
  };
  await page.reload();
  await untilHydrated(page);

  await expect(alert(page)).toContainText(text("form.not_finished"));
  await expect(alert(page)).toContainText(
    reasonText("identity_provider_unavailable"),
  );
  await expect(main(page)).not.toContainText(text("form.unreachable"));
  await expect(save(page)).toHaveCount(0);
  expect((await draftOf(page, person))?.marked).toHaveLength(1);

  delete keeping.before;
  await tryAgain(page).click();
  await expect(page).toHaveURL(DONE);
  expect(keeping.recorded).toHaveLength(1);
  oneKey(api, person);
});

/** What the ledger can refuse the version that is being finished for, when the fields say something else by then. */
const REFUSALS = [
  {
    name: "too little there",
    reason: "insufficient_quantity",
    refusal: new Refusal(409, "insufficient_quantity", {
      shortfall: {
        holder: { kind: "account", account_id: ACCOUNT.current },
        asset_id: ASSET.gel,
        bucket: "available",
        on: day("2026-11-03"),
        quantity: amount("600.000000000000000000"),
      },
    }),
    shown: [
      reasonText("insufficient_quantity"),
      text("shortfall.available", {
        place: PLACE,
        amount: "600.00",
        unit: "GEL",
        day: "3 Nov 2026",
      }),
    ],
  },
  {
    name: "a reason of a field",
    reason: "validation_error",
    refusal: new Refusal(422, "validation_error", {
      fields: [{ path: "booked_on", reason: "account_closed" }],
    }),
    shown: [
      text("form.labelled", {
        label: text("entry.day"),
        reason: reasonText("account_closed"),
      }),
    ],
  },
] as const;

for (const { name, refusal, shown, reason } of REFUSALS)
  test(`a finished version that is refused, for ${name}, is said with all of it, and the newer text stays`, async ({
    page,
    api,
    person,
  }) => {
    const { keeping } = ledger(api, person);
    await open(page, `/operations/new/cash_out?on=2026-10-31`);
    await type(page);
    await losesRequest(page, api);
    await quantity(page).fill("1350.00");
    keeping.refuse = ({ quantity }) => {
      if (quantity === "1300.00") throw refusal;
    };
    await page.reload();
    await untilHydrated(page);

    await expect(alert(page)).toContainText(text("form.refused_before"));
    await expect(alert(page)).toContainText(
      text("entry.sentence_out", {
        amount: "1,300.00",
        unit: "GEL",
        place: PLACE,
        day: "31 Oct 2026",
      }),
    );
    for (const words of shown) await expect(alert(page)).toContainText(words);
    await expect(quantity(page)).toHaveValue("1350.00");
    await expect(quantity(page)).not.toHaveAttribute("aria-invalid", "true");
    await expect(onDay(page)).not.toHaveAttribute("aria-invalid", "true");
    expect(
      (await draftOf(page, person, "/operations/new/cash_out"))?.marked,
    ).toEqual([]);
    await checkScreen(page, {
      refused: [502, reason === "validation_error" ? 422 : 409],
    });

    await save(page).click();
    await expect(page).toHaveURL(DONE);
    const out = { ...BODY, type: "cash_out" };
    expect(sentBy(api, person)).toEqual([
      out,
      out,
      { ...out, quantity: "1350.00" },
    ]);
    oneKey(api, person);
  });

test("after a save, a reload and the back button send nothing more", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, "/accounts?on=2026-10-31");
  await open(page, START);
  await type(page);
  await save(page).click();
  await expect(page).toHaveURL(DONE);
  await page.reload();
  await untilHydrated(page);
  await expect(note(page, text("form.saved"))).toBeVisible();
  await page.goBack();
  await expect(heading(page)).toHaveText(text("accounts.title"));
  await page.goForward();
  await expect(heading(page)).toHaveText(operationTitle());
  expect(requestsOf(api, person)).toHaveLength(1);
});

test("the session is gone when the day before is loaded: the person is at the form again", async ({
  page,
  context,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, START);
  await type(page);
  const key = (await draftOf(page, person))?.key;
  await context.clearCookies({ name: "portled_ui_session" });
  await main(page)
    .getByRole("button", { name: text("held.show"), exact: true })
    .click();

  await expect(page.getByText(text("form.restored"))).toBeVisible();
  await expect(page).toHaveURL(START);
  await expect(quantity(page)).toHaveValue("1300.00");
  expect((await draftOf(page, person))?.key).toBe(key);
  expect(requestsOf(api, person)).toEqual([]);
});
