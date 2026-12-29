// The Idempotency-Key on the real system: a refused key can be used again with other content, a used one gets
// `idempotency_key_reused`, and the earlier content sent again gives the same operation and records nothing.
//
// The form itself is locked while an answer is awaited, and finishes by itself when it opens again. So changed content
// under a used key is sent here as the form's action gets it, with real requests of the browser's session.

import { expect, type Page, test } from "@playwright/test";

import { text } from "../../app/text/text";
import { untilHydrated } from "../browser/screen";
import { newPerson, signIn } from "./keycloak";
import { UI_URL } from "./stack";

const main = (page: Page) => page.getByRole("main");
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const choice = (page: Page, name: string) =>
  main(page).getByRole("combobox", { name, exact: true });
const textbox = (page: Page, name: string) =>
  main(page).getByRole("textbox", { name, exact: true });

test("a refused key is used again, and a used one records nothing more", async ({
  page,
}) => {
  const person = await newPerson();
  await page.goto("/accounts/new");
  await signIn(page, person);
  await expect(button(page, text("form.save"))).toBeEnabled();
  await untilHydrated(page);
  await choice(page, text("account_form.kind")).selectOption("wallet");
  await textbox(page, text("account_form.label")).fill("Cash");
  await button(page, text("form.save")).click();
  await expect(page).not.toHaveURL(/\/accounts\/new/);

  const posted: { url: string; form: URLSearchParams }[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().includes("/operations/"))
      posted.push({
        url: request.url(),
        form: new URLSearchParams(request.postData() ?? ""),
      });
  });
  await page.goto("/operations/new/cash_out");
  await untilHydrated(page);
  await choice(page, text("entry.account")).selectOption({ label: "Cash" });
  await choice(page, text("entry.what")).selectOption("GEL");
  await textbox(page, text("entry.amount")).fill("5");
  await button(page, text("form.save")).click();

  // Nothing is there, so nothing can go out.
  await expect(textbox(page, text("entry.amount"))).toHaveAccessibleDescription(
    /5\.00 GEL/,
  );
  await main(page).getByText(text("entry.cash_in"), { exact: true }).click();
  await textbox(page, text("entry.amount")).fill("7");
  await button(page, text("form.save")).click();
  await expect(page).toHaveURL(/\/operations\/[0-9a-f-]{36}$/);
  const id = new URL(page.url()).pathname.split("/").at(-1) ?? "";

  const [refused, original] = posted;
  if (refused === undefined || original === undefined)
    throw new Error("The form didn't send twice");
  expect(original.form.get("_key")).toBe(refused.form.get("_key"));

  /** Every entry that the person has, as the list of operations shows it. */
  const entries = async () => {
    await page.goto("/operations");
    const list = main(page).getByRole("list", {
      name: text("operations.title"),
    });
    await expect(list).toBeVisible();
    return list
      .getByRole("link")
      .evaluateAll((links) => links.map((it) => it.getAttribute("href")));
  };
  expect(await entries()).toEqual([`/operations/${id}`]);

  /** The same submission again, as the form's action gets it. */
  const send = async (changes: Record<string, string>) => {
    const form = new URLSearchParams(original.form);
    for (const [name, value] of Object.entries(changes)) form.set(name, value);
    const response = await page.request.post(original.url, {
      headers: {
        Origin: UI_URL,
        "content-type": "application/x-www-form-urlencoded",
      },
      data: `${form}`,
    });
    return { status: response.status(), body: await response.text() };
  };
  const [version] = JSON.parse(original.form.get("_marked") ?? "[]") as {
    id: string;
    values: Record<string, string>;
  }[];
  if (version === undefined) throw new Error("Nothing was marked");
  const changed = { ...version.values, quantity: "8" };
  const other = "0193a6d0-0000-4000-8000-000000000001";

  const reused = await send({
    _id: other,
    _version: other,
    quantity: "8",
    _marked: JSON.stringify([version, { id: other, values: changed }]),
  });
  // Nothing else gives this status and this state: the API has answered that the key is used, and then the first content
  // with its operation.
  expect(reused.status).toBe(409);
  expect(reused.body).toContain("saved_before");
  expect(reused.body).toContain(`/operations/${id}`);

  const again = await send({ _id: "0193a6d0-0000-4000-8000-000000000002" });
  expect(again.status).toBe(200);
  expect(again.body).toContain(`/operations/${id}`);

  expect(await entries()).toEqual([`/operations/${id}`]);
});
