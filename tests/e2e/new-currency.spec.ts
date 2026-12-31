// On the real API: a person who has only ever used GEL exchanges into a currency they never had, sees it on the assets
// screen without a value, and enters its rate.

import { expect, type Page, test } from "@playwright/test";

import { text } from "../../app/text/text";
import { untilHydrated } from "../browser/screen";
import { newPerson, signIn } from "./keycloak";

const main = (page: Page) => page.getByRole("main");
const link = (page: Page, name: string) =>
  main(page).getByRole("link", { name, exact: true });
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const choice = (page: Page, name: string) =>
  main(page).getByRole("combobox", { name, exact: true });
const textbox = (page: Page, name: string) =>
  main(page).getByRole("textbox", { name, exact: true });

test("a person who only used GEL exchanges into a new currency, sees it unvalued, and enters its rate", async ({
  page,
}) => {
  const person = await newPerson();
  await page.goto("/?on=2026-10-01");
  await signIn(page, person);
  await untilHydrated(page);

  // Set up a portfolio that has only ever used GEL.
  await link(page, text("first_day.change_currency")).click();
  await choice(page, text("settings.currency")).selectOption("GEL");
  await button(page, text("form.save")).click();
  await expect(page).toHaveURL("/?on=2026-10-01");

  await link(page, text("first_day.add_institution")).click();
  await textbox(page, text("institution.name")).fill("Bank A");
  await choice(page, text("institution.type")).selectOption("bank");
  await choice(page, text("institution.country")).selectOption("GE");
  await button(page, text("form.save")).click();
  await expect(page).toHaveURL("/?on=2026-10-01");

  await link(page, text("first_day.add_account")).click();
  await choice(page, text("account_form.kind")).selectOption("bank");
  await choice(page, text("account_form.institution")).selectOption({
    label: text("account.institution", {
      institution: "Bank A",
      country: "Georgia",
    }),
  });
  await textbox(page, text("account_form.label")).fill("Current");
  await button(page, text("account_form.add_currency")).click();
  await choice(page, text("account_form.currency", { number: 1 })).selectOption(
    "GEL",
  );
  await button(page, text("form.save")).click();
  await expect(page).toHaveURL("/?on=2026-10-01");

  await link(
    page,
    text("first_day.add_balance", { account: "Bank A, Current" }),
  ).click();
  await main(page)
    .getByRole("radio", { name: text("balance.purpose_opening") })
    .check();
  await textbox(page, text("balance.source")).fill("App of Bank A");
  await textbox(page, text("balance.held", { unit: "GEL" })).fill("1000");
  await button(page, text("form.save")).click();
  await expect(
    main(page).getByRole("status").getByText(text("form.saved")),
  ).toBeVisible();
  await button(page, text("rows.done")).click();
  await expect(page).toHaveURL("/?on=2026-10-01");
  await expect(
    main(page)
      .getByRole("paragraph")
      .getByRole("link", {
        name: text("assets.total", { amount: "1,000.00", currency: "GEL" }),
        exact: true,
      }),
  ).toBeVisible();

  // Exchange GEL into EUR on the next day, a currency the person has never used.
  await page.goto("/operations/new/fx?on=2026-10-02");
  await untilHydrated(page);
  await choice(page, text("entry.fx_debit_account")).selectOption({
    label: text("holding.account", {
      institution: "Bank A",
      account: "Current",
    }),
  });
  await choice(page, text("entry.fx_debit_currency")).selectOption("GEL");
  await textbox(page, text("entry.fx_debit_amount")).fill("290");
  await choice(page, text("entry.fx_credit_account")).selectOption({
    label: text("holding.account", {
      institution: "Bank A",
      account: "Current",
    }),
  });
  await choice(page, text("entry.fx_credit_currency")).selectOption("EUR");
  await textbox(page, text("entry.fx_credit_amount")).fill("100");
  await button(page, text("form.save")).click();

  await expect(page).toHaveURL(/\/operations\/[0-9a-f-]{36}\?on=2026-10-02$/);
  await expect(main(page)).toContainText("290.00");
  await expect(main(page)).toContainText("100.00");
  await expect(main(page)).toContainText("EUR");

  // On the assets screen, EUR appears without a value and the total is partial.
  await page.goto("/?on=2026-10-02");
  await untilHydrated(page);
  await expect(
    main(page)
      .getByRole("paragraph")
      .getByRole("link", {
        name: text("assets.total_partial", {
          amount: "710.00",
          currency: "GEL",
        }),
        exact: true,
      }),
  ).toBeVisible();
  await expect(main(page)).toContainText("100.00");
  await expect(main(page)).toContainText("EUR");
  await expect(main(page).getByText(text("assets.not_valued"))).toBeVisible();

  // Enter the rate for EUR in GEL and see the total become complete.
  await main(page)
    .getByRole("listitem")
    .filter({ hasText: "EUR" })
    .getByRole("link", { name: text("rate.add_rate") })
    .click();
  await textbox(
    page,
    text("rate.worth", { asset: "EUR", currency: "GEL" }),
  ).fill("2.90");
  await textbox(page, text("rate.source")).fill("Bank A");
  await button(page, text("form.save")).click();

  await expect(page).toHaveURL("/?on=2026-10-02");
  await expect(
    main(page)
      .getByRole("paragraph")
      .getByRole("link", {
        name: text("assets.total", { amount: "1,000.00", currency: "GEL" }),
        exact: true,
      }),
  ).toBeVisible();
  await expect(main(page).getByText(text("assets.missing"))).toHaveCount(0);
  await expect(main(page).getByText(text("assets.not_valued"))).toHaveCount(0);
});
