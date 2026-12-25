import { expect, type Page, test } from "@playwright/test";

import { text } from "../../app/text/text";
import { untilHydrated } from "../browser/screen";
import { loadDemo } from "./demo";
import { newPerson, passwordField, signIn } from "./keycloak";

const ON = "31 Oct 2026";
const MATCHES = text("known.matches", { day: ON });
const CALCULATED = text("known.calculated");

/** The whole list on 31 October 2026, in its order: the groups and their holdings of docs/mockups/screens.html. */
const LIST = [
  [
    "Canada",
    "",
    text("assets.not_valued"),
    text("assets.without_value", { count: 1 }),
  ],
  ["Bank E, Savings", "3,400.00 CAD", text("assets.not_valued"), CALCULATED],
  ["Georgia", "", "1,007.41", ""],
  ["Bank A, Current", "700.00 GEL", "259.26", MATCHES],
  [
    "Bank A, Current",
    "0.00 USD",
    "0.00",
    text("known.differs", { day: ON, stated: "5.00" }),
  ],
  [
    "Bank A, Deposit 41",
    "2,020.00 GEL",
    "748.15",
    `${text("holding.locked", { amount: "2,020.00", day: "2 Oct 2027" })}; ${MATCHES}`,
  ],
  ["Russian Federation", "", "15,866.67", ""],
  [
    "Broker C, Shares",
    "600 Example Co",
    "9,000.00",
    `${text("holding.blocked", { amount: "200" })}; ${CALCULATED}`,
  ],
  ["Broker D, Shares", "400 Example Co", "6,000.00", CALCULATED],
  [
    "Pension fund P, Savings plan",
    "78,000.00 RUB",
    "866.67",
    `${text("holding.pension", { amount: "78,000.00" })}; ${text("known.older_statement", { day: "30 Sep 2026" })}`,
  ],
  [text("group.no_country"), "", "2,985.00", ""],
  ["Wallet 1", "0.995 Ether", "2,985.00", CALCULATED],
];

const button = (page: Page, name: string) => page.getByRole("button", { name });

test("a person signs in, finds the demo portfolio, and signs out for good", async ({
  page,
  context,
  browser,
}) => {
  const person = await newPerson();
  await loadDemo(browser, person);

  await page.goto("/");
  await signIn(page, person);
  await expect(
    page.getByText(text("frame.person", { name: person.name })),
  ).toBeVisible();
  await untilHydrated(page);
  await page.getByLabel(text("view.date")).fill("2026-10-31");
  await button(page, text("view.apply")).click();

  const list = page.getByRole("table", {
    name: text("assets.caption", { day: ON }),
  });
  await expect(list).toBeVisible();
  const rows = await list
    .getByRole("row")
    .evaluateAll((all) =>
      all
        .slice(1)
        .map((row) =>
          [...row.children].map((cell) =>
            (cell as HTMLElement).innerText.replaceAll(/\n+/g, "; "),
          ),
        ),
    );
  expect(rows).toEqual(LIST);

  const main = page.getByRole("main");
  await expect(
    main.getByRole("link", {
      name: text("assets.total_partial", {
        amount: "19,859.07",
        currency: "USD",
      }),
    }),
  ).toBeVisible();
  await expect(
    main.getByText(
      text("assets.available_partial", {
        amount: "15,244.26",
        currency: "USD",
      }),
    ),
  ).toBeVisible();
  await expect(
    main.getByText(
      text("assets.oldest_quote", { day: "12 Sep 2026", count: 49 }),
    ),
  ).toBeVisible();
  // The one account that keeps it partial, and why.
  const missing = main.getByRole("listitem");
  await expect(missing).toHaveCount(1);
  await expect(missing).toContainText("Bank E, Savings");
  await expect(missing).toContainText("3,400.00 CAD");
  await expect(missing).toContainText(
    text("unvalued.rate", { from: "CAD", into: "USD", day: ON }),
  );

  const before = await context.cookies();
  await button(page, text("sign_out.button")).click();
  // Nothing in between: portled-ui is alone in this browser's session at Keycloak.
  await expect(page).toHaveURL("/signed-out");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    text("signed_out.title"),
  );

  await context.addCookies(before);
  const answer = await context.request.get("/", { maxRedirects: 0 });
  expect(answer.status()).toBe(302);
  expect(answer.headers().location).toBe("/auth/sign-in?return_to=%2F");

  await page.getByRole("link", { name: text("sign_in.again") }).click();
  await expect(passwordField(page)).toBeVisible();
});
