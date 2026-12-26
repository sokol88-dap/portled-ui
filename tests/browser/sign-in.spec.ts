import { type BrowserContext, expect, type Page } from "@playwright/test";

import { DRAFT_PREFIX, SIGNED_OUT_AT } from "../../app/forms/drafts";
import { reasonText } from "../../app/text/codes";
import { text } from "../../app/text/text";
import { newPerson, type Person } from "../support/visitor";
import { checkScreen, listen, markup, open } from "./screen";
import { test } from "./test";

const heading = (page: Page) => page.getByRole("heading", { level: 1 });
const button = (page: Page, name: string) => page.getByRole("button", { name });
const link = (page: Page, name: string) => page.getByRole("link", { name });

const greeting = (page: Page, { name }: Person) =>
  page.getByText(text("frame.person", { name: name ?? "" }));

/** The page as a whole: its heading, and the title of its tab. */
async function shows(page: Page, title: string): Promise<void> {
  await expect(heading(page)).toHaveText(title);
  await expect(page).toHaveTitle(text("page.title", { page: title }));
}

/** There is no form yet that keeps a draft. */
const typeADraft = (page: Page) =>
  page.evaluate((prefix) => {
    sessionStorage.setItem(`${prefix}/accounts/new`, "1300.50");
    sessionStorage.setItem("something-else", "stays");
  }, DRAFT_PREFIX);
const keptIn = (page: Page) =>
  page.evaluate(() =>
    Object.keys(sessionStorage)
      // React Router notes how far down each page was, which says nothing about anyone.
      .filter((key) => key !== "react-router-scroll-positions")
      .sort(),
  );

/** What the browser would send with the session's cookie from before. */
async function opensNothing(
  context: BrowserContext,
  cookies: Awaited<ReturnType<BrowserContext["cookies"]>>,
): Promise<void> {
  await context.addCookies(cookies);
  const answer = await context.request.get("/", { maxRedirects: 0 });
  expect(answer.status()).toBe(302);
  expect(answer.headers().location).toBe("/auth/sign-in?return_to=%2F");
}

test.describe("the first page", () => {
  test("names the person", async ({ page, person }) => {
    await open(page, "/");
    await expect(greeting(page, person)).toBeVisible();
    await checkScreen(page);
  });

  test("says nothing about a name that is missing", async ({
    page,
    api,
    keycloak,
  }) => {
    keycloak.signsIn(newPerson(api, null));
    await open(page, "/");

    await expect(button(page, text("sign_out.button"))).toBeEnabled();
    await expect(page.getByRole("banner").getByRole("paragraph")).toHaveCount(
      0,
    );
    await expect(
      page.getByText(text("frame.person", { name: "" }).trim()),
    ).toHaveCount(0);
    expect(await markup(page)).not.toContain("undefined");
    await checkScreen(page);
  });

  test("a long name wraps", async ({ page, api, keycloak }) => {
    keycloak.signsIn(newPerson(api, "Example_".repeat(20)));
    await open(page, "/");
    await checkScreen(page);
  });
});

test.describe("signing out", () => {
  test("asks nothing, and the next sign-in asks for the password", async ({
    page,
    context,
    keycloak,
    person,
  }) => {
    await open(page, "/");
    // Without signing out Keycloak lets this browser in again by itself.
    await context.clearCookies({ name: "portled_ui_session" });
    await open(page, "/");
    await expect(greeting(page, person)).toBeVisible();

    await button(page, text("sign_out.button")).click();
    await expect(page).toHaveURL("/signed-out");
    await shows(page, text("signed_out.title"));
    await checkScreen(page);

    await link(page, text("sign_in.again")).click();
    await expect(greeting(page, person)).toBeVisible();
    expect(keycloak.signIns(person)).toEqual([
      { askedForPassword: true },
      { askedForPassword: false },
      { askedForPassword: true },
    ]);
  });

  test("Keycloak asks if another application shares its session, and all is over here without an answer", async ({
    page,
    context,
    keycloak,
    person,
  }) => {
    keycloak.sharesSession(person);
    await open(page, "/");
    await typeADraft(page);
    const before = await context.cookies();

    await button(page, text("sign_out.button")).click();
    await expect(heading(page)).toHaveText("Do you want to log out?");

    // A page of ours that removes no draft itself.
    await open(page, "/nowhere");
    expect(await keptIn(page)).toEqual(["something-else"]);
    expect(keycloak.hasSession(person)).toBe(true);
    await opensNothing(context, before);
  });

  test("the other tabs lose their drafts too, and leave their page", async ({
    page,
    context,
    keycloak,
    person,
  }) => {
    const other = await context.newPage();
    listen(other);
    for (const tab of [page, other]) {
      await open(tab, "/");
      await typeADraft(tab);
    }
    const sent: string[] = [];
    page.on("request", (request) => {
      if (request.method() === "POST")
        sent.push(new URL(request.url()).pathname);
    });

    await button(page, text("sign_out.button")).click();

    for (const tab of [page, other]) {
      await expect(tab).toHaveURL("/signed-out");
      expect(await keptIn(tab)).toEqual(["something-else"]);
    }
    // The tab that signs out doesn't hear itself, or it would leave before its form is sent.
    expect(sent).toEqual(["/auth/sign-out"]);
    expect(keycloak.hasSession(person)).toBe(false);
    const stored = await other.evaluate(() => Object.entries(localStorage));
    expect(stored).toEqual([
      [
        SIGNED_OUT_AT,
        expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/),
      ],
    ]);
  });

  test("a tab that shows nobody's page loses its drafts too", async ({
    page,
    context,
    keycloak,
    person,
  }) => {
    const missing = await context.newPage();
    await open(missing, "/nowhere");
    await typeADraft(missing);
    // This one had a session, and came back while Keycloak was away.
    const problem = await context.newPage();
    await open(problem, "/");
    await typeADraft(problem);
    await context.clearCookies({ name: "portled_ui_session" });
    await keycloak.refuseConnections();
    await open(problem, "/");
    await shows(problem, text("sign_in.unavailable"));
    await keycloak.recovers();

    await open(page, "/");
    await expect(greeting(page, person)).toBeVisible();
    await button(page, text("sign_out.button")).click();
    await expect(page).toHaveURL("/signed-out");

    for (const tab of [missing, problem])
      await expect.poll(() => keptIn(tab)).toEqual(["something-else"]);
    // They say nothing about a person, so they stay.
    await expect(missing).toHaveURL("/nowhere");
    await shows(problem, text("sign_in.unavailable"));
  });

  test("the drafts are gone before the request leaves", async ({
    page,
    person,
  }) => {
    await open(page, "/");
    await expect(greeting(page, person)).toBeVisible();
    await typeADraft(page);
    // The event comes to the window last, and the browser sends the form after that. The page says it by itself, because
    // Playwright can't ask one that is about to leave.
    const seen = Promise.withResolvers<string[]>();
    await page.exposeFunction("tell", seen.resolve);
    await page.evaluate(() => {
      window.addEventListener("submit", () => {
        const { tell } = window as unknown as {
          tell: (keys: string[]) => void;
        };
        tell(Object.keys(sessionStorage));
      });
    });

    await button(page, text("sign_out.button")).click();
    expect(await seen.promise).toEqual(["something-else"]);

    await expect(page).toHaveURL("/signed-out");
  });

  test("the page after it removes a draft that a reopened tab brings back", async ({
    page,
  }) => {
    await open(page, "/nowhere");
    await typeADraft(page);
    await open(page, "/signed-out");

    await expect.poll(() => keptIn(page)).toEqual(["something-else"]);
  });

  test("says so if Keycloak couldn't be told, and tries again", async ({
    page,
    keycloak,
    person,
  }) => {
    await open(page, "/");
    await keycloak.refuseConnections();
    await button(page, text("sign_out.button")).click();

    await expect(page).toHaveURL("/signed-out?keycloak=unreachable");
    await shows(page, text("signed_out.incomplete"));
    await expect(
      page.getByText(text("signed_out.incomplete_help")),
    ).toBeVisible();
    await checkScreen(page);

    await keycloak.recovers();
    await button(page, text("action.try_again")).click();
    // Its session was never revoked, so this time Keycloak asks.
    await button(page, "Logout").click();
    await shows(page, text("signed_out.title"));
    expect(keycloak.hasSession(person)).toBe(false);
  });
});

test.describe("the ledger", () => {
  test("can't be reached, and is tried again", async ({
    page,
    api,
    person,
  }) => {
    await api.refuseConnections();
    const response = await open(page, "/");
    expect(response?.status()).toBe(503);
    await shows(page, text("ledger.unreachable"));
    await expect(page.getByRole("time")).toBeVisible();
    await checkScreen(page);

    await api.acceptConnections();
    await link(page, text("action.try_again")).click();
    await expect(greeting(page, person)).toBeVisible();
    await shows(page, text("assets.title"));
  });

  for (const reason of ["access_denied", "account_disabled"] as const)
    test(`gives no access: ${reason}`, async ({
      page,
      context,
      api,
      person,
    }) => {
      api.for(person.subject).refuses("GET /auth/me", 403, reason);
      const response = await open(page, "/");
      expect(response?.status()).toBe(403);
      await shows(page, text("access.none"));
      await expect(page.getByText(reasonText(reason))).toBeVisible();
      await checkScreen(page);

      const other = await context.newPage();
      await open(other, "/");
      await shows(other, text("access.none"));
      await button(page, text("sign_out.button")).click();
      await expect(page).toHaveURL("/signed-out");
      await expect(other).toHaveURL("/signed-out");
    });

  test("can't check who it is, and says how long to wait", async ({
    page,
    api,
    person,
  }) => {
    const reason = "identity_provider_unavailable";
    const refuse = (headers: Record<string, string>) => {
      api.for(person.subject).refuses("GET /auth/me", 503, reason, {}, headers);
    };
    const wait = text("ledger.wait", { seconds: 30 });
    refuse({ "Retry-After": "30" });
    const response = await open(page, "/");
    expect(response?.status()).toBe(503);
    await shows(page, text("error.general"));
    await expect(page.getByText(reasonText(reason))).toBeVisible();
    await expect(page.getByText(wait)).toBeVisible();
    await checkScreen(page);

    refuse({});
    await link(page, text("action.try_again")).click();
    await expect(page.getByText(wait)).toHaveCount(0);
    await expect(page.getByText(reasonText(reason))).toBeVisible();

    api.for(person.subject).answers("GET /auth/me", {
      id: person.id,
      issuer: "http://localhost:8080/realms/portled",
      subject: person.subject,
    });
    await link(page, text("action.try_again")).click();
    await expect(greeting(page, person)).toBeVisible();
  });
});

test.describe("signing in", () => {
  test("two tabs that open together both get in", async ({
    page,
    context,
    person,
  }) => {
    const other = await context.newPage();
    const tabs = [
      { tab: page, path: "/?on=2026-10-01" },
      { tab: other, path: "/?on=2026-10-02" },
    ];
    await Promise.all(tabs.map(({ tab, path }) => open(tab, path)));

    for (const { tab, path } of tabs) {
      await expect(greeting(tab, person)).toBeVisible();
      await expect(tab).toHaveURL(path);
    }
  });

  test("isn't possible while Keycloak is away, and is tried again", async ({
    page,
    keycloak,
    person,
  }) => {
    await keycloak.refuseConnections();
    const response = await open(page, "/?on=2026-10-31");
    expect(response?.status()).toBe(503);
    await shows(page, text("sign_in.unavailable"));
    await checkScreen(page);

    await keycloak.recovers();
    await link(page, text("action.try_again")).click();
    await expect(greeting(page, person)).toBeVisible();
    await expect(page).toHaveURL("/?on=2026-10-31");
  });

  test("isn't possible for someone whose token has ended meanwhile, and the session stays", async ({
    page,
    context,
    api,
    keycloak,
    person,
  }) => {
    // So the next page has to ask the ledger who it is.
    await api.refuseConnections();
    await open(page, "/");
    await shows(page, text("ledger.unreachable"));
    const before = await context.cookies();
    await api.acceptConnections();
    // The access token of the sign-in. Beside it Keycloak gave an ID token and a refresh token.
    api.refusesToken(keycloak.issued().at(-3) ?? "");
    await keycloak.refuseConnections();

    const response = await open(page, "/");
    expect(response?.status()).toBe(503);
    await shows(page, text("sign_in.unavailable"));
    await expect(
      page.getByText(text("sign_in.unavailable_help")),
    ).toBeVisible();
    await expect(link(page, text("action.try_again"))).toBeVisible();
    await checkScreen(page);
    expect(await context.cookies()).toEqual(before);
    expect(keycloak.signIns(person)).toHaveLength(1);
  });

  test("can't be finished, and starts again", async ({
    page,
    keycloak,
    person,
  }) => {
    keycloak.deniesSignIn();
    const response = await open(page, "/");
    expect(response?.status()).toBe(400);
    await shows(page, text("sign_in.refused"));
    await checkScreen(page);

    await keycloak.reset();
    keycloak.signsIn(person);
    await link(page, text("sign_in.again")).click();
    await expect(greeting(page, person)).toBeVisible();
  });

  test("isn't accepted by the ledger", async ({ page, api, person }) => {
    api.for(person.subject).refuses("GET /auth/me", 401, "invalid_token");
    const response = await open(page, "/");
    expect(response?.status()).toBe(502);
    await shows(page, text("sign_in.not_accepted"));
    await expect(link(page, text("sign_in.again"))).toBeVisible();
    await checkScreen(page);
  });
});
