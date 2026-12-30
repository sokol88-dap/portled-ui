import { expect, type Locator, type Page } from "@playwright/test";

import { caption } from "../../app/text/specimen";
import { text } from "../../app/text/text";
import { checkScreen, markup, open } from "./screen";
import { test } from "./test";

test.use({ specimen: true });

const HIDDEN = "/specimen?amounts=hidden";

test("every component passes the checks of a screen", async ({ page }) => {
  await open(page, "/specimen");
  await checkScreen(page);
});

test("with amounts hidden the page passes them too", async ({ page }) => {
  await open(page, HIDDEN);
  await checkScreen(page);
});

test("a refused field is announced with its reason", async ({ page }) => {
  await open(page, "/specimen");
  const refused = [
    [
      page.getByRole("textbox", { name: caption("fields.name_refused") }),
      caption("fields.name_refusal"),
    ],
    [
      page.getByRole("combobox", {
        name: caption("fields.account_refused"),
        exact: true,
      }),
      caption("fields.account_refusal"),
    ],
    [
      page.getByLabel(caption("fields.date_refused")),
      caption("fields.date_refusal", { day: "2 Oct 2026" }),
    ],
    [
      page.getByRole("textbox", { name: caption("fields.amount_refused") }),
      caption("fields.amount_refusal", { held: "1,000.00", day: "1 Oct 2026" }),
      caption("fields.amount_hint"),
    ],
    [
      page.getByRole("checkbox", { name: caption("fields.switch_refused") }),
      caption("fields.switch_refusal"),
    ],
    [
      page.getByRole("textbox", {
        name: text("entry.fee_amount"),
        exact: true,
      }),
      caption("fields.transfer_fee_refusal"),
    ],
  ] as const;
  for (const [field, reason, hint] of refused) {
    await expect(field).toHaveAttribute("aria-invalid", "true");
    // The refusal is heard before the hint.
    await expect(field).toHaveAccessibleDescription(
      hint === undefined ? reason : `${reason} ${hint}`,
    );
    await expect(page.getByText(reason)).toBeVisible();
  }

  const taken = page.getByRole("textbox", { name: caption("fields.name") });
  await expect(taken).toHaveAccessibleDescription(caption("fields.name_hint"));
  await expect(taken).not.toHaveAttribute("aria-invalid");
});

test("an amount is typed as text, and arrives as it was typed", async ({
  page,
}) => {
  await open(page, "/specimen");
  const field = page.getByRole("textbox", { name: caption("fields.amount") });
  await field.fill("1300.500000000000000001");
  await expect(field).toHaveValue("1300.500000000000000001");
  await expect(field).toHaveAttribute("inputmode", "decimal");
});

test("a dialog keeps the focus and gives it back", async ({ page }) => {
  await open(page, "/specimen");
  const opener = page.getByRole("button", { name: caption("dialog.open") });
  const dialog = page.getByRole("dialog", { name: caption("dialog.title") });
  await expect(dialog).toBeHidden();

  for (const leave of [
    () => page.keyboard.press("Escape"),
    () => page.getByRole("button", { name: caption("dialog.cancel") }).click(),
  ]) {
    await opener.focus();
    await page.keyboard.press("Enter");
    await expect(dialog).toBeVisible();
    await expect(dialog.locator(":focus")).toHaveCount(1);
    // It walks through the dialog, and fails if anything behind it gets the focus.
    await checkScreen(page);
    await leave();
    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();
  }
});

test("a dialog opens again right after Escape", async ({ page }) => {
  await open(page, "/specimen");
  const opener = page.getByRole("button", { name: caption("dialog.open") });
  const isOpen = (expected: boolean) =>
    page.waitForFunction(
      (state) => document.querySelector("dialog")?.open === state,
      expected,
      { timeout: 2000 },
    );
  await opener.focus();
  // The browser says a moment after it closed the dialog that it did. Several rounds, to come before that word.
  for (let round = 0; round < 10; round++) {
    await page.keyboard.press("Enter");
    await isOpen(true);
    await page.keyboard.press("Escape");
    await isOpen(false);
  }
});

test("a message that comes later is in a region that was there before", async ({
  page,
}) => {
  await open(page, "/specimen");
  const saved = page
    .getByRole("status")
    .filter({ hasText: caption("messages.saved") });
  await expect(saved).toHaveCount(0);
  const regions = await page.getByRole("status").count();

  await page.getByRole("button", { name: caption("messages.save") }).click();

  await expect(saved).toBeVisible();
  await expect(page.getByRole("status")).toHaveCount(regions);
});

/** Every amount of the specimen, as it is shown. */
const SHOWN = [
  "2,020.00",
  "78,000.00",
  "748.15",
  "866.67",
  "3,400.00",
  "1,000.00",
  "2,000.00",
  "0.500000000000000001",
  "12,345,678,901,234,567,890.123456789012345678",
  "0.00",
  "5.00",
  // In an excerpt, the name of a sheet, a reason, and the source of an opening.
  "1200.00",
  "1250.50",
  "156.00",
  "1 044.00",
];
/** The same as the API writes them, if that differs. */
const WRITTEN = SHOWN.map((amount) => amount.replaceAll(/[, ]/g, ""));
/** Numbers with a point that aren't amounts: the example of a hint, and the days in the excerpts. */
const NO_AMOUNT = ["1300.50", "14.10", "31.10"];

test("with amounts hidden none is in the page, its attributes or its title", async ({
  page,
}) => {
  await open(page, "/specimen");
  // The list is whole, and the search finds each of them while it is visible.
  const words = await page.locator("main").innerText();
  const numbers = new Set(words.match(/\d[\d, ]*\.\d+/g));
  expect([...numbers].sort()).toEqual([...SHOWN, ...NO_AMOUNT].sort());
  const shown = await markup(page);
  expect(SHOWN.filter((amount) => !shown.includes(amount))).toEqual([]);

  // In the server's answer, and in the page that the browser made of it.
  const answer = await page.request.get(HIDDEN);
  await open(page, HIDDEN);
  for (const html of [await answer.text(), await markup(page)])
    expect(
      [...SHOWN, ...WRITTEN].filter((amount) => html.includes(amount)),
    ).toEqual([]);
  await expect(page.getByText(text("amount.hidden")).first()).toBeAttached();
  await expect(page.getByText(text("document.hidden")).first()).toBeVisible();
  // A day says nothing about how much there is.
  await expect(page.getByText("31 Oct 2026").first()).toBeVisible();
});

test("each state of how well a number is known has words, also one that a newer ledger brings", async ({
  page,
}) => {
  await open(page, "/specimen");
  const states = page
    .getByRole("heading", { name: caption("known.heading") })
    .locator("..")
    .getByRole("listitem");
  const chosen = "31 Oct 2026";
  const older = "30 Sep 2026";
  const stated = "5.00";
  expect(
    await states.evaluateAll((items) =>
      items.map((item) =>
        [...item.children].map(({ textContent }) => textContent),
      ),
    ),
  ).toEqual([
    [text("known.statement", { day: chosen })],
    [text("known.calculated")],
    [text("known.older_statement", { day: older })],
    [text("known.matches", { day: chosen })],
    [text("known.matched", { day: older })],
    [text("known.differs", { day: chosen, stated })],
    [text("known.differed", { day: older, stated, calculated: "0.00" })],
    [
      text("known.calculated"),
      text("known.before_start", { day: older, stated }),
    ],
    [text("known.unanchored")],
    [text("known.unanchored"), text("known.matches", { day: chosen })],
    [text("known.not_yet")],
    [text("known.not_yet"), text("known.differs", { day: older, stated })],
    [text("known.unclear")],
  ]);
  // A difference alone asks for attention.
  const colours = await states.evaluateAll((items) =>
    items.map((item) =>
      [...item.children].map((child) => getComputedStyle(child).color),
    ),
  );
  const [quiet] = colours[0] ?? [];
  expect(
    colours.flatMap((some, index) =>
      some.some((colour) => colour !== quiet) ? [index] : [],
    ),
  ).toEqual([5, 6]);
});

test("an operation says in words what it is, who takes part, and what moves where", async ({
  page,
}) => {
  await open(page, "/specimen");
  const rows = page
    .getByRole("heading", { name: caption("operations.heading") })
    .locator("..")
    .getByRole("listitem");
  const said = (await rows.allInnerTexts())
    // Those with a long name are below.
    .filter((words) => !words.includes("_"))
    .map((words) => words.replaceAll(/\n+/g, "; "));
  const account = "Bank A, Pension fund P";
  const transfer = text("operation.transfer");
  const later = text("operation.leg_on", { day: "2 Oct 2026" });
  expect(said).toEqual([
    `31 Oct 2026; ${text("operation.opening")}; ${caption("operations.source")}; 2,020.00 GEL`,
    `31 Oct 2026; ${text("operation.buy")}; ${text("operation.with", { account })}; −1,000.00 GEL; ${later}; −5.00 GEL; ${text("operation.leg_fee")}; ${later}`,
    `2 Oct 2026; ${transfer}; ${text("operation.to", { account })}; −2,000.00 GEL`,
    `2 Oct 2026; ${transfer}; ${text("operation.on_its_way_to", { account })}; −2,000.00 GEL`,
    `2 Oct 2026; ${transfer}; ${text("operation.on_its_way")}; −2,000.00 GEL`,
    `2 Oct 2026; ${text("operation.restrict")}; −5.00 GEL; ${text("operation.leg_available")}; +5.00 GEL; ${text("operation.leg_blocked")}`,
    `1 Oct 2026; ${transfer}; +5.00 GEL; ${text("operation.leg_later", { day: "31 Oct 2026" })}; +5.00 GEL; ${account}; ${text("operation.leg_counts", { day: "2 Oct 2026" })}`,
    `1 Oct 2026; ${text("operation.cash_in")}; ${text("operation.voided")}`,
    `1 Oct 2026; ${text("operation.unknown")}; +5.00 GEL; ${text("operation.leg_other")}`,
  ]);
  await expect(
    page.getByText(`${caption("amounts.signed")} +2,020.00`),
  ).toBeVisible();
});

test("a word of 4,000 letters and an empty text have their place", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await open(page, "/specimen");
  const word = page.getByText("x".repeat(4000));
  await expect(word).toBeVisible();
  const box = await word.boundingBox();
  expect(box?.width).toBeLessThanOrEqual(360);
  await expect(page.getByText(text("document.empty"))).toBeVisible();
});

/** The texts and boxes in this part of the page that reach beyond a box around them, or beyond the part. */
const stickingOut = (part: Locator) =>
  part.evaluate((area) => {
    const found: string[] = [];
    const nodes = document.createTreeWalker(
      area,
      NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
    );
    while (nodes.nextNode()) {
      const range = document.createRange();
      range.selectNode(nodes.currentNode);
      const { right, width } = range.getBoundingClientRect();
      if (width === 0) continue;
      let around = nodes.currentNode.parentElement;
      for (; around && area.contains(around); around = around.parentElement) {
        // A box of text has no width of its own to keep to.
        if (getComputedStyle(around).display === "inline") continue;
        const beyond = right - around.getBoundingClientRect().right;
        // Widths are rounded.
        if (beyond > 1)
          found.push(
            `${nodes.currentNode.nodeName} by ${Math.round(beyond)} px out of ${around.outerHTML.slice(0, 60)}`,
          );
      }
    }
    return found;
  });

for (const width of [1280, 360])
  test(`a long word stays in its component at ${width} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await open(page, "/specimen");
    const name = caption("specimen.long_name");
    const main = page.getByRole("main");
    await expect(
      main.getByRole("textbox", { name }),
    ).toHaveAccessibleDescription(`${name} ${name}`);
    await expect(main.getByRole("button", { name })).toBeVisible();
    await expect(main.getByRole("link", { name })).toBeVisible();
    await expect(main.getByRole("group", { name })).toBeVisible();
    await expect(main.getByRole("radio", { name })).toBeVisible();
    expect.soft(await stickingOut(main)).toEqual([]);

    await page.getByRole("button", { name: caption("dialog.open") }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText(name)).toBeVisible();
    expect.soft(await stickingOut(dialog)).toEqual([]);
    // It scrolls inside itself, so the page doesn't show it.
    const cutOff = await dialog.evaluate(
      ({ scrollWidth, clientWidth }) => scrollWidth - clientWidth,
    );
    expect(cutOff).toBeLessThanOrEqual(0);
  });

test("long words and amounts in a table wrap wherever the table is one", async ({
  page,
}) => {
  await open(page, "/specimen");
  // From the narrowest window in which a row isn't a block yet.
  for (const width of [641, 700, 800, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const widest = await page.evaluate(
      () => document.documentElement.scrollWidth,
    );
    expect(widest).toBeLessThanOrEqual(width);
    // An amount of a usual length stays whole beside them, also in a sentence.
    for (const amount of ["78,000.00", "0.500000000000000001"]) {
      const lines = await page
        .getByRole("table")
        .getByText(amount, { exact: true })
        .last()
        .evaluate((element) => element.getClientRects().length);
      expect(lines, `${amount} at ${width} px`).toBe(1);
    }
  }
});

test("on a narrow screen each cell of a table has its label", async ({
  page,
}) => {
  await open(page, "/specimen");
  const table = page.getByRole("table").first();
  const label = () =>
    table
      .getByRole("cell")
      .first()
      .evaluate((cell) => getComputedStyle(cell, "::before").content);
  expect(await label()).toBe("none");

  await page.setViewportSize({ width: 360, height: 800 });
  expect(await label()).toContain(caption("table.statement"));
  await expect(table.getByRole("rowheader")).not.toHaveCount(0);
});

test("the rows of a table stand in groups, each with a name and cells of its own", async ({
  page,
}) => {
  await open(page, "/specimen");
  const table = page.getByRole("table", { name: caption("table.grouped") });
  // The head, and the two groups.
  await expect(table.getByRole("rowgroup")).toHaveCount(3);
  const group = table.getByRole("rowgroup").nth(1).getByRole("row");
  await expect(group).toHaveCount(2);
  await expect(group.first().getByRole("rowheader")).toHaveText(
    caption("fields.group_georgia"),
  );
  await expect(group.first().getByRole("rowheader")).toHaveAttribute(
    "scope",
    "rowgroup",
  );
  await expect(group.first().getByRole("cell")).toHaveText(["", "748.15", ""]);

  // As a list it has no line for an empty cell, and the browser no roles for it.
  await page.setViewportSize({ width: 360, height: 800 });
  await expect(
    table.locator("tbody").first().locator("tr").first().locator("td:visible"),
  ).toHaveText(["748.15"]);
});

test.describe("in another time zone", () => {
  test.use({ timezoneId: "Asia/Kathmandu" });

  test("a moment comes in UTC and changes to the browser's zone", async ({
    page,
  }) => {
    const answer = await page.request.get("/specimen");
    expect(await answer.text()).toContain("22 Dec 2026, 21:15 UTC");

    await open(page, "/specimen");
    await expect(page.getByText("23 Dec 2026, 03:00")).toBeVisible();
    await expect(page.getByText("22 Dec 2026, 21:15 UTC")).toHaveCount(0);
  });
});

/** The heading that says where the person is now. */
const heading = (page: Page) => page.getByRole("heading", { level: 1 });

test("after a navigation the focus is on the heading", async ({
  page,
  person,
}) => {
  // The start page needs a session.
  await open(page, "/");
  await expect(page.getByText(person.name ?? "")).toBeVisible();
  await open(page, "/specimen");
  // The first page leaves the focus to the browser, and so does a change of the query.
  await expect(heading(page)).not.toBeFocused();
  await page
    .getByRole("link", { name: caption("specimen.hide") })
    .press("Enter");
  await expect(
    page.getByRole("link", { name: caption("specimen.show") }),
  ).toBeFocused();

  await page.getByRole("link", { name: caption("buttons.link") }).click();
  await expect(heading(page)).toHaveText(text("assets.title"));
  await expect(heading(page)).toBeFocused();
});

test("a page that fails in the browser has the title of the error page, and gives it back", async ({
  page,
  person,
}) => {
  // The start page needs a session.
  await open(page, "/");
  await expect(page.getByText(person.name ?? "")).toBeVisible();
  await open(page, "/specimen");
  const failing = page.getByRole("link", {
    name: caption("buttons.sentence_link"),
  });
  const failed = text("page.title", { page: text("error.general") });

  await failing.click();
  await expect(heading(page)).toHaveText(text("error.general"));
  await expect(heading(page)).toBeFocused();
  await expect(page).toHaveTitle(failed);
  await page.goBack();
  await expect(page).toHaveTitle(caption("specimen.title"));

  await failing.click();
  await expect(page).toHaveTitle(failed);
  await page.getByRole("link", { name: text("error.start") }).click();
  await expect(heading(page)).toHaveText(text("assets.title"));
  await expect(page).toHaveTitle(
    text("page.title", { page: text("assets.title") }),
  );
});

test("a second failure in a row has a time of its own", async ({ page }) => {
  await page.clock.setFixedTime("2026-10-31T12:00:00Z");
  await open(page, "/specimen");
  await page.getByRole("link", { name: caption("specimen.hide") }).click();
  await expect(
    page.getByRole("link", { name: caption("specimen.show") }),
  ).toBeVisible();

  // From here on the server gives no answer to a navigation.
  await page.route("**/specimen.data*", (route) => route.abort());
  await page.goBack();
  await expect(heading(page)).toHaveText(text("error.general"));
  const time = page.getByRole("time");
  await expect(time).toHaveAttribute("datetime", "2026-10-31T12:00:00.000Z");

  await page.clock.setFixedTime("2026-10-31T12:30:00Z");
  await page.goForward();
  await expect(time).toHaveAttribute("datetime", "2026-10-31T12:30:00.000Z");
  await expect(heading(page)).toHaveText(text("error.general"));
});

test("the page of a failure says when it happened, and nothing of the error", async ({
  page,
}) => {
  const response = await open(page, "/specimen?broken");
  expect(response?.status()).toBe(500);
  await expect(heading(page)).toHaveText(text("error.general"));
  await expect(page).toHaveTitle(
    text("page.title", { page: text("error.general") }),
  );
  await expect(page.getByRole("time")).toBeVisible();
  expect(await page.content()).not.toContain("1234.56");
  await checkScreen(page);
});

test("a panel stands beside the page where there is room, and in its place where there isn't", async ({
  page,
}) => {
  await open(page, "/specimen?panel");
  const panel = page.getByRole("region", { name: caption("panel.name") });
  const name = caption("specimen.long_name");
  await checkScreen(page);
  for (const width of [360, 640, 1023, 1024, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const isBeside = width >= 1024;
    // The page has one heading of the first level, whichever that is.
    await expect(heading(page)).toHaveText(
      isBeside ? caption("specimen.title") : name,
    );
    await expect(panel.getByRole("heading", { name })).toBeVisible();
    expect
      .soft(await stickingOut(page.getByRole("main")), `at ${width} px`)
      .toEqual([]);
  }
  // The walk with Tab has scrolled the panel itself down to its last link.
  await panel.evaluate((element) => {
    element.scrollTop = 0;
  });
  // It stays in view, and what it can't show at once is a scroll away.
  await page.evaluate(() => {
    scrollTo(0, document.documentElement.scrollHeight);
  });
  await expect(panel.getByRole("link").first()).toBeInViewport();
});

test("what a record states, its excerpts and its versions have words, also where nothing is stated", async ({
  page,
}) => {
  await open(page, "/specimen");
  const said = async (title: string) =>
    (
      await page
        .getByRole("heading", { name: title, exact: true })
        .locator("..")
        .getByRole("listitem")
        .allInnerTexts()
    )
      .map((words) => words.replaceAll(/\n+/g, "; "))
      .filter((words) => !words.includes("_"));
  expect(await said(caption("facts.heading"))).toEqual([
    `${caption("facts.sent")}; Bank A, Deposit 41; 2 Oct 2026; −2,000.00 GEL`,
    caption("facts.unknown"),
  ]);
  const words = caption("evidence.words");
  const sheet = caption("evidence.sheet");
  expect((await said(caption("evidence.heading"))).slice(1)).toEqual([
    `${text("evidence.sheet_cells", { sheet, cells: "A7:D7" })}; ${words}; ${text("evidence.open_file")}`,
    `${text("evidence.cells", { cells: "A7:D7" })}; ${words}; ${text("evidence.open_file")}`,
    `${text("evidence.row", { row: 7 })}; ${words}; ${text("evidence.open_file")}`,
    `${text("evidence.rows", { first: 7, last: 9 })}; ${words}; ${text("evidence.open_file")}`,
  ]);
  for (const nothing of ["evidence.by_hand", "evidence.unclear"] as const)
    await expect(page.getByText(text(nothing)).first()).toBeVisible();
  const at = (number: number) =>
    text("revision.at", { number, moment: "1 Nov 2026, 09:05 UTC" });
  const versions = (await said(caption("history.heading"))).filter((it) =>
    it.includes("1 Nov 2026"),
  );
  expect(versions).toEqual([
    `${text("revision.void")}; ${at(3)}; ${caption("history.reason")}`,
    `${text("revision.original")}; ${at(1)}; ${text("operation.cash_in")}`,
  ]);
  await expect(page.getByText(text("revision.unknown"))).toBeVisible();
});
