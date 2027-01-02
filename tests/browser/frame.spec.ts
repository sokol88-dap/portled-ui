import { expect, type Page } from "@playwright/test";

import { todayInUtc } from "../../app/dates/business-date";
import { formatDate } from "../../app/dates/business-date";
import { reasonText } from "../../app/text/codes";
import { text } from "../../app/text/text";
import { elevenMinutesLater, MOVING_CLOCK } from "../support/moving-clock";
import { day, holds, portfolio } from "../support/portfolio";
import { startServer } from "../support/server";
import type { StandInApi } from "../support/stand-in-api";
import { StandInKeycloak } from "../support/stand-in-keycloak";
import { newPerson } from "../support/visitor";
import { checkScreen, markup, open, untilHydrated } from "./screen";
import { test } from "./test";

const date = (page: Page) => page.getByLabel(text("view.date"));
const currency = (page: Page) =>
  page.getByRole("combobox", { name: text("view.currency") });
const button = (page: Page, name: string) => page.getByRole("button", { name });
const listOf = (page: Page, day: string) =>
  page.getByRole("table", { name: text("assets.caption", { day }) });

test.beforeEach(({ api, person }) => {
  holds(api, person, portfolio());
});

test.describe("the chosen date and currency", () => {
  test("survive a link, a reload and the back button", async ({ page }) => {
    await open(page, "/");
    // Without a choice it is today, and the saved display currency.
    await expect(date(page)).toHaveValue(todayInUtc());
    await expect(currency(page)).toHaveValue("USD");
    // Every one that there is. The person's own come first, and each part is by code.
    const parts = currency(page).locator("optgroup");
    await expect(parts).toHaveCount(2);
    for (const [index, name, options] of [
      [
        0,
        text("view.own_currencies"),
        [
          "CAD, Canadian Dollar",
          "GEL, Lari",
          "RUB, Russian Ruble",
          "USD, US Dollar",
        ],
      ],
      [
        1,
        text("view.other_currencies"),
        ["CHF, Swiss Franc", "JPY, Yen", "KWD, Kuwaiti Dinar", "XAU, Gold"],
      ],
    ] as const) {
      await expect(parts.nth(index)).toHaveAttribute("label", name);
      await expect(parts.nth(index).getByRole("option")).toHaveText(options);
    }

    await date(page).fill("2026-10-31");
    await currency(page).selectOption("GEL");
    await button(page, text("view.apply")).click();
    await expect(page).toHaveURL("/?on=2026-10-31&in=GEL");
    const shows = async () => {
      await expect(listOf(page, "31 Oct 2026")).toBeVisible();
      await expect(date(page)).toHaveValue("2026-10-31");
      await expect(currency(page)).toHaveValue("GEL");
    };
    await shows();

    const link = page
      .getByRole("navigation")
      .getByRole("link", { name: text("assets.title") });
    await expect(link).toHaveAttribute("aria-current", "page");
    await link.click();
    await expect(page).toHaveURL("/?on=2026-10-31&in=GEL");
    await shows();
    await page.reload();
    await shows();

    await date(page).fill("2026-09-30");
    await date(page).press("Enter");
    await expect(page).toHaveURL("/?on=2026-09-30&in=GEL");
    await expect(listOf(page, "30 Sep 2026")).toBeVisible();
    // The keyboard goes on where it was.
    await expect(date(page)).toBeFocused();
    await page.goBack();
    await expect(page).toHaveURL("/?on=2026-10-31&in=GEL");
    await shows();
    await checkScreen(page);
  });

  test("leave the address once it is today in the display currency again", async ({
    page,
  }) => {
    await open(page, "/?on=2026-10-31&in=GEL&group=kind");
    await date(page).fill(todayInUtc());
    await currency(page).selectOption("USD");
    await button(page, text("view.apply")).click();
    await expect(page).toHaveURL("/?group=kind");
    await expect(listOf(page, formatDate(todayInUtc()))).toBeVisible();

    await open(page, "/?on=2026-10-31");
    await date(page).fill("");
    await button(page, text("view.apply")).click();
    await expect(page).toHaveURL("/");
    await expect(date(page)).toHaveValue(todayInUtc());
  });

  test("a date that is being typed asks for nothing until it is whole", async ({
    page,
    api,
    person,
  }) => {
    await open(page, "/?on=2026-10-31");
    const asked = () =>
      api
        .requests(person.subject)
        .filter(({ call }) => call === "GET /portfolio/summary")
        .map(({ query }) => query.as_of);
    // Month, day and year one after the other, as the browser's language has them. Each year on the way is a date too.
    await date(page).focus();
    await page.keyboard.type("09302025");
    await expect(date(page)).toHaveValue("2025-09-30");
    await expect(page).toHaveURL("/?on=2026-10-31");
    await page.keyboard.press("Enter");
    await expect(listOf(page, "30 Sep 2025")).toBeVisible();
    expect(asked()).toEqual(["2026-10-31", "2025-09-30"]);
  });

  test("work without a script", async ({ browser, server, person }) => {
    expect(person.id).not.toBe("");
    const context = await browser.newContext({
      javaScriptEnabled: false,
      baseURL: server.publicUrl,
    });
    const page = await context.newPage();
    // How the list stands is kept.
    await page.goto("/?group=kind&closed=bank&closed=wallet");
    await date(page).fill("2026-10-31");
    await currency(page).selectOption("RUB");
    await button(page, text("view.apply")).click();
    await expect(page).toHaveURL(
      "/?group=kind&closed=bank&closed=wallet&on=2026-10-31&in=RUB",
    );
    await expect(listOf(page, "31 Oct 2026")).toBeVisible();
    await expect(
      page.getByRole("link", { name: text("kind.wallet") }),
    ).toHaveAttribute("aria-expanded", "false");
    await context.close();
  });

  for (const { when, early } of [
    { when: "are chosen", early: true },
    { when: "are chosen, the currency a little later,", early: false },
  ])
    test(`${when} before the page is hydrated, and count`, async ({ page }) => {
      await open(page, "/");
      const scripts = Promise.withResolvers<undefined>();
      await page.route("**/static/*.js", async (route) => {
        await scripts.promise;
        await route.continue();
      });
      // It has loaded only once its scripts have.
      await page.goto("/", { waitUntil: "commit" });
      await date(page).fill("2026-10-31");
      if (early) await currency(page).selectOption("GEL");
      scripts.resolve(undefined);
      await untilHydrated(page);
      if (!early) await currency(page).selectOption("GEL");
      await expect(date(page)).toHaveValue("2026-10-31");
      await expect(currency(page)).toHaveValue("GEL");

      await button(page, text("view.apply")).click();
      await expect(page).toHaveURL("/?on=2026-10-31&in=GEL");
      await expect(listOf(page, "31 Oct 2026")).toBeVisible();
      await expect(date(page)).toHaveValue("2026-10-31");
      await expect(currency(page)).toHaveValue("GEL");
    });

  test("count as the browser brings them back with the page", async ({
    page,
  }) => {
    await open(page, "/?on=2026-10-31");
    await date(page).fill("2026-09-30");
    await currency(page).selectOption("GEL");
    await open(page, "/signed-out");
    await page.goBack();
    await untilHydrated(page);
    await expect(listOf(page, "31 Oct 2026")).toBeVisible();
    await expect(date(page)).toHaveValue("2026-09-30");
    await expect(currency(page)).toHaveValue("GEL");

    await button(page, text("view.apply")).click();
    await expect(page).toHaveURL("/?on=2026-09-30&in=GEL");
    await expect(listOf(page, "30 Sep 2026")).toBeVisible();
    await expect(date(page)).toHaveValue("2026-09-30");
    await expect(currency(page)).toHaveValue("GEL");
  });

  test("a day that no calendar has is refused beside the control, and shows no amount", async ({
    page,
    api,
    person,
  }) => {
    const response = await open(page, "/?on=2026-02-30&in=GEL");
    expect(response?.status()).toBe(200);
    await expect(date(page)).toHaveAttribute("aria-invalid", "true");
    await expect(date(page)).toHaveAccessibleDescription(
      reasonText("invalid_date"),
    );
    await expect(date(page)).toHaveValue("");
    await expect(page.getByText(text("assets.no_day"))).toBeVisible();
    await expect(page.getByRole("table")).toHaveCount(0);
    expect(await page.content()).not.toMatch(/78,?000/);
    const calls = api.requests(person.subject).map(({ call }) => call);
    expect(calls).not.toContain("GET /portfolio/summary");
    await checkScreen(page);

    await date(page).fill("2026-10-31");
    await date(page).press("Enter");
    await expect(page).toHaveURL("/?on=2026-10-31&in=GEL");
    await expect(listOf(page, "31 Oct 2026")).toBeVisible();
    await expect(date(page)).not.toHaveAttribute("aria-invalid");
  });

  test("what is no code of a currency is refused beside the control", async ({
    page,
  }) => {
    await open(page, "/?on=2026-10-31&in=dollars");
    await expect(currency(page)).toHaveAccessibleDescription(
      reasonText("unknown_currency"),
    );
    await expect(currency(page)).toHaveValue("");
    // No quantity depends on it.
    await expect(listOf(page, "31 Oct 2026")).toBeVisible();
    await checkScreen(page);

    await currency(page).selectOption("RUB");
    await button(page, text("view.apply")).click();
    await expect(page).toHaveURL("/?on=2026-10-31&in=RUB");
  });

  test("a code that the ledger's list doesn't have is refused beside the control, and values are in the display currency", async ({
    page,
    api,
    person,
  }) => {
    const refused = async () => {
      await open(page, "/?on=2026-10-31&in=ZZZ");
      await expect(currency(page)).toHaveAccessibleDescription(
        reasonText("unknown_currency"),
      );
      await expect(currency(page)).toHaveValue("");
      await expect(
        listOf(page, "31 Oct 2026").getByRole("columnheader", {
          name: text("assets.value", { currency: "USD" }),
        }),
      ).toBeVisible();
      // The ledger would refuse it, so it isn't asked.
      const asked = api
        .requests(person.subject)
        .filter(({ call }) => call === "GET /portfolio/summary");
      expect(asked.at(-1)?.query).not.toHaveProperty("currency");
    };
    await refused();
    await checkScreen(page);
    await currency(page).selectOption("JPY");
    await button(page, text("view.apply")).click();
    await expect(page).toHaveURL("/?on=2026-10-31&in=JPY");

    // Also if there is nothing to choose from.
    await page.setViewportSize({ width: 1280, height: 800 });
    api.for(person.subject).sends("GET /settings", 500, "");
    await refused();
  });

  test("a currency of nobody's own is chosen as the address says", async ({
    page,
  }) => {
    await open(page, "/?in=CHF");
    await expect(currency(page)).toHaveValue("CHF");
    await expect(currency(page)).not.toHaveAttribute("aria-invalid");
  });

  test("the list is there without the person's currencies", async ({
    page,
    api,
    person,
  }) => {
    api.for(person.subject).sends("GET /settings", 500, "");
    await open(page, "/?on=2026-10-31&in=GEL");
    await expect(listOf(page, "31 Oct 2026")).toBeVisible();
    await expect(currency(page)).toHaveValue("GEL");
    await expect(currency(page).getByRole("option")).toHaveText(["GEL"]);
    await open(page, "/?on=2026-10-31");
    await expect(date(page)).toHaveValue("2026-10-31");
    await expect(currency(page)).toHaveCount(0);
  });
});

test.describe("today", () => {
  const today = todayInUtc();
  const hint = (page: Page) =>
    page.getByRole("banner").getByRole("status").filter({ hasText: "UTC" });

  for (const { zone, time, way } of [
    { zone: "Asia/Tokyo", time: "17:00:00Z", way: "view.already" },
    { zone: "America/Los_Angeles", time: "02:00:00Z", way: "view.still" },
  ] as const)
    test.describe(`in ${zone}`, () => {
      test.use({ timezoneId: zone });

      test("offers the day that it is there", async ({ page }) => {
        // It is 02:00 of the next day in Tokyo, and still the evening before in Los Angeles.
        await page.clock.setFixedTime(`${today}T${time}`);
        await open(page, "/");
        const local = await page.evaluate(() =>
          new Date().toLocaleDateString("sv-SE"),
        );
        expect(local).not.toBe(today);
        await expect(date(page)).toHaveValue(today);
        await expect(hint(page)).toContainText(
          text(way, {
            local: formatDate(day(local)),
            today: formatDate(today),
          }),
        );
        await checkScreen(page);

        await page
          .getByRole("link", {
            name: text("view.show_day", { day: formatDate(day(local)) }),
          })
          .click();
        await expect(page).toHaveURL(`/?on=${local}`);
        await expect(date(page)).toHaveValue(local);
        await expect(listOf(page, formatDate(day(local)))).toBeVisible();
        // The day is chosen now, so nothing is to be said.
        await expect(hint(page)).toHaveCount(0);
      });
    });

  test.describe("once midnight in UTC has passed since the page was loaded", () => {
    /** Five minutes into the next day. The page was loaded on the day before. */
    const passMidnight = (page: Page) =>
      page.clock.setFixedTime(
        Date.parse(`${today}T00:00:00Z`) + (24 * 60 + 5) * 60_000,
      );

    // The second one names no day either, because no calendar has it.
    for (const address of ["/?on=2026-10-31", "/?on=2026-02-30"])
      test(`the day before can be chosen at ${address}`, async ({ page }) => {
        await open(page, address);
        await passMidnight(page);
        await date(page).fill(today);
        await button(page, text("view.apply")).click();
        await expect(page).toHaveURL(`/?on=${today}`);
        await expect(listOf(page, formatDate(today))).toBeVisible();
        await expect(date(page)).toHaveValue(today);
      });

    test("a choice of the currency alone chooses no day", async ({ page }) => {
      await open(page, "/");
      await passMidnight(page);
      await currency(page).selectOption("GEL");
      await button(page, text("view.apply")).click();
      await expect(page).toHaveURL("/?in=GEL");
    });
  });

  test("has no hint where the day is the same", async ({ page }) => {
    await page.clock.setFixedTime(`${today}T12:00:00Z`);
    await open(page, "/");
    await expect(listOf(page, formatDate(today))).toBeVisible();
    await expect(hint(page)).toHaveCount(0);
  });
});

test.describe("hidden amounts", () => {
  test("are absent from what the server sends, before any script runs", async ({
    page,
    browser,
    server,
  }) => {
    await open(page, "/?on=2026-10-31");
    expect(await markup(page)).toContain("78,000");
    await button(page, text("amounts.hide")).click();
    await expect(button(page, text("amounts.show"))).toBeVisible();

    const context = await browser.newContext({
      javaScriptEnabled: false,
      baseURL: server.publicUrl,
      storageState: await page.context().storageState(),
    });
    const bare = await context.newPage();
    await bare.goto("/?on=2026-10-31");
    await expect(listOf(bare, "31 Oct 2026")).toBeVisible();
    // No script has changed it, so it is the rendering of the server. The scripts hold the data of the page.
    const html = await markup(bare);
    for (const amount of ["78,000", "78000", "2,020", "2020.0", "0.995"])
      expect(html).not.toContain(amount);
    await expect(bare.getByText(text("amount.hidden")).first()).toBeAttached();

    // The button works there too.
    await button(bare, text("amounts.show")).click();
    await expect(bare).toHaveURL("/?on=2026-10-31");
    expect(await markup(bare)).toContain("78,000");
    await context.close();
  });

  test("the button keeps the page, its address and its place", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 500 });
    await open(page, "/?on=2026-10-31&in=GEL");
    await expect(listOf(page, "31 Oct 2026")).toBeVisible();
    await page.evaluate(() => {
      // Only a page that stays has it.
      (window as unknown as { mark: string }).mark = "same";
      scrollTo(0, 60);
    });
    const entries = await page.evaluate(() => history.length);
    const place = () =>
      page.evaluate(() => ({
        mark: (window as unknown as { mark?: string }).mark,
        scrolled: scrollY,
      }));
    const before = await place();
    expect(before.scrolled).toBe(60);

    for (const [name, next] of [
      ["amounts.hide", "amounts.show"],
      ["amounts.show", "amounts.hide"],
    ] as const) {
      const pressed = button(page, text(name));
      // Without the scrolling that a click of Playwright may begin with.
      await pressed.evaluate((element) => {
        element.focus({ preventScroll: true });
      });
      await page.keyboard.press("Enter");
      await expect(button(page, text(next))).toBeFocused();
      await expect(page).toHaveURL("/?on=2026-10-31&in=GEL");
      expect(await place()).toEqual(before);
    }
    // The back button leads to the page before, and not to the same one.
    expect(await page.evaluate(() => history.length)).toBe(entries);
  });

  test.describe("while Keycloak is away and the token is over", () => {
    /** Presses the button then, and brings Keycloak back once the page says so. */
    async function fails(
      page: Page,
      api: StandInApi,
      proceed: () => Promise<void>,
    ): Promise<void> {
      // A pair of its own, because the clocks of both are moved.
      const keycloak = await StandInKeycloak.start();
      const server = await startServer(
        { ...keycloak.environment(), PORTLED_UI_API_URL: api.url },
        MOVING_CLOCK,
      );
      keycloak.serves(server.publicUrl);
      const person = newPerson(api);
      holds(api, person, portfolio());
      keycloak.signsIn(person);
      await open(page, `${server.publicUrl}${CHOSEN}`);
      await elevenMinutesLater(server, keycloak);
      await keycloak.refuseConnections();

      await button(page, text("amounts.hide")).click();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        text("sign_in.unavailable"),
      );
      await expect(page).toHaveURL(`${server.publicUrl}${CHOSEN}`);
      await expect(date(page)).toHaveValue("2026-10-31");
      await expect(currency(page)).toHaveValue("GEL");

      await keycloak.recovers();
      // It rests for five seconds after an attempt that failed.
      await elevenMinutesLater(server, keycloak);
      await proceed();
      await server.stop();
      await keycloak.stop();
    }
    const CHOSEN = "/?on=2026-10-31&in=GEL";
    const at = (page: Page) => page.evaluate(() => location.search);

    test("the page keeps its address, and a date that is chosen there counts", async ({
      page,
      api,
    }) => {
      await fails(page, api, async () => {
        await date(page).fill("2026-09-30");
        await button(page, text("view.apply")).click();
        await expect(listOf(page, "30 Sep 2026")).toBeVisible();
        expect(await at(page)).toBe("?on=2026-09-30&in=GEL");
      });
    });

    test("the link to the assets keeps the date and the currency", async ({
      page,
      api,
    }) => {
      await fails(page, api, async () => {
        await page
          .getByRole("navigation")
          .getByRole("link", { name: text("assets.title") })
          .click();
        await expect(listOf(page, "31 Oct 2026")).toBeVisible();
        expect(await at(page)).toBe("?on=2026-10-31&in=GEL");
      });
    });

    test("trying again leads back to the page, and the button works", async ({
      page,
      api,
    }) => {
      await fails(page, api, async () => {
        await page
          .getByRole("link", { name: text("action.try_again") })
          .click();
        await expect(listOf(page, "31 Oct 2026")).toBeVisible();
        expect(await at(page)).toBe("?on=2026-10-31&in=GEL");
        await button(page, text("amounts.hide")).click();
        await expect(button(page, text("amounts.show"))).toBeVisible();
      });
    });
  });

  test("if the session has ended and the ledger is away, the page says so, and its links keep the date", async ({
    page,
    context,
    api,
  }) => {
    await open(page, "/?on=2026-10-31&in=GEL");
    await context.clearCookies({ name: "portled_ui_session" });
    await api.refuseConnections();
    await button(page, text("amounts.hide")).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      text("ledger.unreachable"),
    );
    await untilHydrated(page);
    await expect(button(page, text("sign_out.button"))).toBeEnabled();
    // Nothing is known of the person yet, so there is no date to choose.
    await expect(date(page)).toHaveCount(0);
    await checkScreen(page);

    await api.acceptConnections();
    await page
      .getByRole("navigation")
      .getByRole("link", { name: text("assets.title") })
      .click();
    await expect(page).toHaveURL("/?on=2026-10-31&in=GEL");
    await expect(listOf(page, "31 Oct 2026")).toBeVisible();
  });

  test("if the session has ended meanwhile, the sign-in leads back to the page", async ({
    page,
    context,
  }) => {
    await open(page, "/?on=2026-10-31&in=GEL");
    await context.clearCookies({ name: "portled_ui_session" });
    await button(page, text("amounts.hide")).click();
    await expect(page).toHaveURL("/?on=2026-10-31&in=GEL");
    // The choice went with the request that nobody had a session for, so it is offered again.
    await expect(listOf(page, "31 Oct 2026")).toBeVisible();
    await expect(button(page, text("amounts.hide"))).toBeEnabled();
  });
});

test("on a phone the navigation lies at the bottom, and hides nothing of the page", async ({
  page,
}) => {
  await open(page, "/?on=2026-10-31");
  const navigation = page.getByRole("navigation", {
    name: text("frame.screens"),
  });
  const link = navigation.getByRole("link");
  // It lists what there is.
  await expect(link).toHaveText([
    text("assets.title"),
    text("accounts.title"),
    text("operations.title"),
    text("frame.rates"),
    text("settings.title"),
  ]);
  const wide = await link.last().boundingBox();
  expect(wide?.y).toBeLessThan(100);

  await page.setViewportSize({ width: 360, height: 640 });
  const bar = await navigation.boundingBox();
  expect(bar).toMatchObject({ x: 0, width: 360 });
  // Each is there whole.
  for (const one of await link.all()) {
    const box = await one.boundingBox();
    expect(box?.x).toBeGreaterThanOrEqual(0);
    expect((box?.x ?? 360) + (box?.width ?? 0)).toBeLessThanOrEqual(360);
  }
  expect((bar?.y ?? 0) + (bar?.height ?? 0)).toBe(640);
  await page.evaluate(() => {
    scrollTo(0, document.documentElement.scrollHeight);
  });
  const last = await page.getByRole("listitem").last().boundingBox();
  const row = await page.getByRole("row").last().boundingBox();
  for (const box of [last, row])
    expect((box?.y ?? 640) + (box?.height ?? 0)).toBeLessThanOrEqual(
      bar?.y ?? 0,
    );
});
