import { expect, test } from "@playwright/test";

import { text } from "../../app/text/text";
import { untilHydrated } from "../browser/screen";
import { loadDemo } from "./demo";
import { newPerson, signIn } from "./keycloak";

test("a person completes the partial total with a Canadian rate", async ({
  page,
  browser,
}) => {
  const person = await newPerson();
  await loadDemo(browser, person);
  await page.goto("/?on=2026-10-31");
  await signIn(page, person);
  const main = page.getByRole("main");
  const total = (words: string) =>
    main.getByRole("link", { name: words, exact: true });
  await expect(
    total(
      text("assets.total_partial", { amount: "19,859.07", currency: "USD" }),
    ),
  ).toBeVisible();
  await untilHydrated(page);

  await main
    .getByRole("listitem")
    .filter({ hasText: "Bank E, Savings" })
    .getByRole("link", { name: text("rate.add_rate") })
    .click();
  await page
    .getByRole("textbox", {
      name: text("rate.worth", { asset: "CAD", currency: "USD" }),
    })
    .fill("0.72");
  await page
    .getByRole("textbox", { name: text("rate.source") })
    .fill("Bank E, website");
  await page
    .getByRole("button", { name: text("form.save"), exact: true })
    .click();

  await expect(page).toHaveURL("/?on=2026-10-31");
  // 19,859.0741 and 2,448.00, which the ledger adds up.
  await expect(
    total(text("assets.total", { amount: "22,307.07", currency: "USD" })),
  ).toBeVisible();
  await expect(
    page.getByRole("status").getByText(text("form.saved"), { exact: true }),
  ).toBeVisible();
  await expect(main.getByText(text("assets.missing"))).toHaveCount(0);
  await expect(main.getByText(text("assets.not_valued"))).toHaveCount(0);

  // It is in use now, with its day and its source.
  await page.goto("/rates?on=2026-10-31");
  await expect(
    page.getByText(text("rates.none_missing", { into: "USD" })),
  ).toBeVisible();
  await expect(main).toContainText(
    text("rates.quote", { asset: "CAD", price: "0.72", currency: "USD" }),
  );
  await expect(main).toContainText("Bank E, website");
});
