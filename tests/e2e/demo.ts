// Loads the demo portfolio as a person does: the script prints an address, and they approve it in a browser.

import { spawn } from "node:child_process";
import { once } from "node:events";
import { join } from "node:path";
import { createInterface } from "node:readline";

import type { Browser, Page } from "@playwright/test";

import { type Person, signIn } from "./keycloak.ts";
import { API_URL, KEYCLOAK_URL, REALM } from "./stack.ts";

const ROOT = join(import.meta.dirname, "../..");

/** In a browser context of its own: portled-cli joins the Keycloak session of the browser that approves it. */
export async function loadDemo(
  browser: Browser,
  person: Person,
): Promise<void> {
  const script = spawn(process.execPath, ["scripts/load-demo.ts"], {
    cwd: ROOT,
    env: {
      PORTLED_UI_API_URL: API_URL,
      PORTLED_UI_OIDC__ISSUER: `${KEYCLOAK_URL}/realms/${REALM}`,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const ended = once(script, "close");
  const written: string[] = [];
  script.stderr.setEncoding("utf8").on("data", (piece: string) => {
    written.push(piece);
  });

  const context = await browser.newContext();
  for await (const line of createInterface(script.stdout)) {
    written.push(line);
    const [address] = /http\S+/.exec(line) ?? [];
    if (address !== undefined)
      await approve(await context.newPage(), address, person);
  }
  await context.close();
  const [code] = (await ended) as [number | null];
  if (code !== 0)
    throw new Error(
      `scripts/load-demo.ts ended with ${code ?? "a signal"}:\n${written.join("\n")}`,
    );
}

async function approve(
  page: Page,
  address: string,
  person: Person,
): Promise<void> {
  await page.goto(address);
  await signIn(page, person);
  await page.getByRole("button", { name: "Yes" }).click();
  await page.getByText("Device Login Successful").waitFor();
}
