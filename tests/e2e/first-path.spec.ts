import { expect, type Page, test } from "@playwright/test";

import { text } from "../../app/text/text";
import { untilHydrated } from "../browser/screen";
import { loadDemo } from "./demo";
import { newPerson, passwordField, signIn } from "./keycloak";

/** What the screen says about each holding on 31 October 2026: the numbers of docs/mockups/screens.html. */
const HOLDINGS = [
  ["Bank A, Current", "700 GEL", "Nothing"],
  ["Bank A, Current", "0 USD", "Nothing"],
  [
    "Bank A, Deposit 41",
    "2,020 GEL",
    "2,020 restricted by the terms of the account",
  ],
  ["Broker C, Shares", "600 Example Co", "200 blocked"],
  ["Broker D, Shares", "400 Example Co", "Nothing"],
  [
    "Pension fund P, Savings plan",
    "78,000 RUB",
    "78,000 restricted as pension savings",
  ],
  ["Wallet 1", "0.995 Ether", "Nothing"],
  ["Bank E, Savings", "3,400 CAD", "Nothing"],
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
    name: text("assets.caption", { day: "31 Oct 2026" }),
  });
  await expect(list).toBeVisible();
  const current = list
    .getByRole("row")
    .filter({ has: page.getByRole("rowheader", { name: "Bank A, Current" }) });
  await expect(
    current.getByRole("cell", { name: "700 GEL", exact: true }),
  ).toBeVisible();
  const rows = await list.getByRole("row").all();
  const shown = await Promise.all(
    rows
      .slice(1)
      .map(async (row) => [
        await row.getByRole("rowheader").innerText(),
        ...(await row.getByRole("cell").allInnerTexts()).slice(0, 2),
      ]),
  );
  // In whatever order the screen has them.
  expect(shown.sort()).toEqual(HOLDINGS.toSorted());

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
