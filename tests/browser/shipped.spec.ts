import { expect } from "@playwright/test";

import { text } from "../../app/text/text";
import { checkScreen, open } from "./screen";
import { test } from "./test";

test("the first page passes the checks of a screen", async ({ page }) => {
  await open(page, "/");
  await checkScreen(page);
});

test("an unknown address says so, and leads back", async ({ page }) => {
  const response = await open(page, "/nowhere");
  expect(response?.status()).toBe(404);
  await expect(page).toHaveTitle(
    text("page.title", { page: text("error.not_found") }),
  );
  await checkScreen(page);

  await page.getByRole("link", { name: text("error.start") }).click();
  await expect(page).toHaveURL("/");
  await expect(
    page.getByRole("heading", { level: 1, name: text("app.name") }),
  ).toBeFocused();
});
