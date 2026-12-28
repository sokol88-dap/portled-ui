// The first day on the real system: somebody new, without the demo, from nothing to a total by the guide alone.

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
const guide = (page: Page) =>
  main(page).getByRole("heading", { name: text("first_day.title") });

test("a new person gets to a first total by what the screen says", async ({
  page,
  browser,
}) => {
  const person = await newPerson();
  await page.goto("/");
  await signIn(page, person);
  await expect(guide(page)).toBeVisible();
  await untilHydrated(page);
  await expect(main(page)).toContainText("USD");

  await link(page, text("first_day.change_currency")).click();
  await choice(page, text("settings.currency")).selectOption("GEL");
  await button(page, text("form.save")).click();
  await expect(page).toHaveURL("/");

  await link(page, text("first_day.add_institution")).click();
  await textbox(page, text("institution.name")).fill("Bank A");
  await choice(page, text("institution.type")).selectOption("bank");
  await choice(page, text("institution.country")).selectOption("GE");
  await button(page, text("form.save")).click();
  await expect(page).toHaveURL("/");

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
  await expect(page).toHaveURL("/");
  const addBalance = text("first_day.add_balance", {
    account: "Bank A, Current",
  });
  await expect(link(page, addBalance)).toBeVisible();

  // Left here, and come back to in another browser: the ledger alone says how far it has come.
  const context = await browser.newContext();
  const other = await context.newPage();
  await other.goto("/");
  await signIn(other, person);
  await expect(link(other, addBalance)).toBeVisible();
  await expect(main(other)).toContainText("Bank A");
  await expect(main(other)).toContainText("GEL");
  await context.close();

  await link(page, addBalance).click();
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

  await expect(page).toHaveURL("/");
  // The total leads to the list, where the one holding has the same words.
  await expect(
    main(page)
      .getByRole("paragraph")
      .getByRole("link", {
        name: text("assets.total", { amount: "1,000.00", currency: "GEL" }),
        exact: true,
      }),
  ).toBeVisible();
  await expect(guide(page)).toHaveCount(0);

  // A day before the first balance has nothing, and no guide.
  await page.getByLabel(text("view.date")).fill("2019-12-31");
  await button(page, text("view.apply")).click();
  await expect(
    main(page).getByText(text("assets.empty_day", { day: "31 Dec 2019" })),
  ).toBeVisible();
  await expect(guide(page)).toHaveCount(0);
});
