// People, made through Keycloak's admin API, and signing in on its own pages.

import { randomBytes } from "node:crypto";

import type { Page } from "@playwright/test";

import { administratorsPassword, KEYCLOAK_URL, REALM } from "./stack.ts";

export interface Person {
  /** As the ID token has it, and the frame shows it. */
  name: string;
  username: string;
  password: string;
}

/** Somebody new, who may use Portled and has never signed in. */
export async function newPerson(): Promise<Person> {
  const mark = randomBytes(4).toString("hex");
  const username = `person-${mark}`;
  const password = randomBytes(18).toString("base64url");
  const administrator = await administration();
  const { headers } = await administrator("POST", "/users", {
    username,
    email: `${username}@mail.example`,
    emailVerified: true,
    firstName: "Person",
    lastName: mark,
    enabled: true,
    credentials: [{ type: "password", value: password, temporary: false }],
  });
  const id = headers.get("location")?.split("/").at(-1) ?? "";
  const role = await administrator("GET", "/roles/portled-user");
  await administrator("POST", `/users/${id}/role-mappings/realm`, [
    await role.json(),
  ]);
  return { name: `Person ${mark}`, username, password };
}

/** The secret that Keycloak made for portled-ui when it imported the realm. */
export async function clientSecret(): Promise<string> {
  const administrator = await administration();
  const found = await administrator("GET", "/clients?clientId=portled-ui");
  // As Keycloak's admin API describes both answers.
  const [client] = (await found.json()) as { id: string }[];
  if (client === undefined) throw new Error("The realm has no portled-ui");
  const secret = await administrator(
    "GET",
    `/clients/${client.id}/client-secret`,
  );
  const { value } = (await secret.json()) as { value: string };
  return value;
}

/** On Keycloak's own page, which the browser has to be on, or on its way to. */
export async function signIn(
  page: Page,
  { username, password }: Person,
): Promise<void> {
  await page.getByLabel("Username or email").fill(username);
  await passwordField(page).fill(password);
  await page.getByRole("button", { name: "Sign In" }).click();
}

export const passwordField = (page: Page) =>
  page.getByRole("textbox", { name: "Password" });

type Administrator = (
  method: "GET" | "POST",
  path: string,
  body?: unknown,
) => Promise<Response>;

/** A token of the administrator lasts for a minute, so each errand gets one of its own. */
async function administration(): Promise<Administrator> {
  const answer = await expectOk(
    fetch(`${KEYCLOAK_URL}/realms/master/protocol/openid-connect/token`, {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "password",
        client_id: "admin-cli",
        username: "admin",
        password: administratorsPassword(),
      }),
    }),
  );
  const { access_token } = (await answer.json()) as { access_token: string };
  return (method, path, body) =>
    expectOk(
      fetch(`${KEYCLOAK_URL}/admin/realms/${REALM}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${access_token}`,
          "Content-Type": "application/json",
        },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      }),
    );
}

/** The error names what was asked, and neither a password nor a token. */
async function expectOk(asked: Promise<Response>): Promise<Response> {
  const answer = await asked;
  if (!answer.ok)
    throw new Error(`Keycloak answered ${answer.status} to ${answer.url}`);
  return answer;
}
