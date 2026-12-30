// The stand-in itself.

import { createHash, createPublicKey, verify } from "node:crypto";

import { afterEach, beforeEach, describe, expect, test } from "vitest";

import { StandInKeycloak } from "../support/stand-in-keycloak";

const PUBLIC_URL = "http://127.0.0.1:3000";
const VERIFIER = "v".repeat(43);
const PERSON = {
  subject: "person-a",
  name: "Person A",
  email: "person-a@mail.example",
};
const PATH = "/realms/portled/protocol/openid-connect";

interface Tokens {
  access_token: string;
  refresh_token: string;
  id_token: string;
  expires_in?: number;
}

let keycloak: StandInKeycloak;
let back: string;
let front: string;
let secret: string;

beforeEach(async () => {
  keycloak = await StandInKeycloak.start();
  const environment = keycloak.environment();
  front = new URL(keycloak.issuer).origin;
  back = environment.PORTLED_UI_OIDC__BACKCHANNEL_URL ?? "";
  secret = environment.PORTLED_UI_OIDC__CLIENT_SECRET ?? "";
  keycloak.serves(PUBLIC_URL);
  keycloak.signsIn(PERSON);
});

afterEach(() => keycloak.stop());

/** Opens the authorization endpoint, and gives the answer with the cookie and the code in it. */
async function authorize(cookie = "", changes: Record<string, string> = {}) {
  const query = new URLSearchParams({
    client_id: "portled-ui",
    response_type: "code",
    scope: "openid profile",
    redirect_uri: `${PUBLIC_URL}/auth/callback`,
    state: "a-state",
    nonce: "a-nonce",
    code_challenge: createHash("sha256").update(VERIFIER).digest("base64url"),
    code_challenge_method: "S256",
    ...changes,
  });
  const response = await fetch(`${front}${PATH}/auth?${query}`, {
    redirect: "manual",
    headers: { cookie },
  });
  const location = URL.parse(response.headers.get("location") ?? "");
  return {
    response,
    cookie: response.headers.get("set-cookie")?.split(";")[0] ?? "",
    query: location?.searchParams ?? new URLSearchParams(),
  };
}

function post(path: string, body: Record<string, string>, origin = back) {
  return fetch(`${origin}${PATH}/${path}`, {
    method: "POST",
    body: new URLSearchParams({
      client_id: "portled-ui",
      client_secret: secret,
      ...body,
    }),
  });
}

function exchange(code: string | null, changes: Record<string, string> = {}) {
  return post("token", {
    grant_type: "authorization_code",
    redirect_uri: `${PUBLIC_URL}/auth/callback`,
    code: code ?? "",
    code_verifier: VERIFIER,
    ...changes,
  });
}

const refresh = (refresh_token: string) =>
  post("token", { grant_type: "refresh_token", refresh_token });

async function tokensOf(response: Response | Promise<Response>) {
  const answer = await response;
  expect(answer.status).toBe(200);
  return (await answer.json()) as Tokens;
}

async function errorOf(response: Response | Promise<Response>) {
  const { error } = (await (await response).json()) as { error?: string };
  return error;
}

/** A person who has just signed in. */
async function signedIn() {
  const { cookie, query } = await authorize();
  return { cookie, tokens: await tokensOf(exchange(query.get("code"))) };
}

function claimsOf(token: string): Record<string, unknown> {
  const claims = Buffer.from(token.split(".")[1] ?? "", "base64url");
  return JSON.parse(claims.toString()) as Record<string, unknown>;
}

const signOut = (cookie: string, more: Record<string, string> = {}) =>
  fetch(
    `${front}${PATH}/logout?${new URLSearchParams({ client_id: "portled-ui", post_logout_redirect_uri: `${PUBLIC_URL}/signed-out`, ...more })}`,
    { redirect: "manual", headers: { cookie } },
  );

test("the discovery document names each address as the real one does", async () => {
  const response = await fetch(
    `${back}/realms/portled/.well-known/openid-configuration`,
  );

  expect(await response.json()).toMatchObject({
    issuer: `${front}/realms/portled`,
    authorization_endpoint: `${front}${PATH}/auth`,
    end_session_endpoint: `${front}${PATH}/logout`,
    revocation_endpoint: `${front}${PATH}/revoke`,
    token_endpoint: `${back}${PATH}/token`,
    jwks_uri: `${back}${PATH}/certs`,
  });
});

test("back-channel timings contain only fixed phase names and timing data", async () => {
  const finish = keycloak.watchBackChannel();
  const discovery = await fetch(
    `${back}/realms/portled/.well-known/openid-configuration`,
  );
  expect(discovery.status).toBe(200);
  await discovery.text();
  await signedIn();
  const keys = await fetch(`${back}${PATH}/certs?query=data-kept-private`);
  expect(keys.status).toBe(200);
  await keys.text();

  expect(
    finish().map(({ startedAtMs, elapsedMs, ...labels }) => {
      expect(startedAtMs).toBeGreaterThan(0);
      expect(elapsedMs).toBeGreaterThanOrEqual(0);
      return labels;
    }),
  ).toEqual([
    { phase: "discovery", outcome: "finished" },
    { phase: "token", outcome: "finished" },
    { phase: "signing_keys", outcome: "finished" },
  ]);

  const next = keycloak.watchBackChannel();
  expect(next()).toEqual([]);
});

test("back-channel timings record a token connection that closes without an answer", async () => {
  const { query } = await authorize();
  const finish = keycloak.watchBackChannel();
  keycloak.answersLost();
  await expect(exchange(query.get("code"))).rejects.toThrow("fetch failed");
  await keycloak.refuseConnections();

  expect(finish()).toMatchObject([{ phase: "token", outcome: "closed" }]);
});

describe("signing in", () => {
  test("gives tokens for a code, once", async () => {
    const { query } = await authorize();
    expect(Object.fromEntries(query)).toMatchObject({
      state: "a-state",
      iss: keycloak.issuer,
    });

    const tokens = await tokensOf(exchange(query.get("code")));

    expect(claimsOf(tokens.id_token)).toMatchObject({
      iss: keycloak.issuer,
      aud: "portled-ui",
      sub: "person-a",
      nonce: "a-nonce",
      name: "Person A",
    });
    expect(claimsOf(tokens.access_token)).toMatchObject({ sub: "person-a" });
    expect(keycloak.issued()).toEqual([
      tokens.access_token,
      tokens.id_token,
      tokens.refresh_token,
    ]);
    expect(await errorOf(exchange(query.get("code")))).toBe("invalid_grant");
  });

  test("asks for a password only without a session", async () => {
    const { cookie } = await authorize();
    await authorize(cookie);

    expect(keycloak.signIns(PERSON)).toEqual([
      { askedForPassword: true },
      { askedForPassword: false },
    ]);
  });

  test.each([false, true])(
    "signs with a key that is published, unless the test says so: %s",
    async (unpublished) => {
      if (unpublished) keycloak.signsWithUnpublishedKey();
      const { tokens } = await signedIn();

      const response = await fetch(`${back}${PATH}/certs`);
      const { keys } = (await response.json()) as { keys: JsonWebKey[] };
      const [header = "", claims = "", signature = ""] =
        tokens.id_token.split(".");
      const valid = keys.some((key) =>
        verify(
          "sha256",
          Buffer.from(`${header}.${claims}`),
          createPublicKey({ key, format: "jwk" }),
          Buffer.from(signature, "base64url"),
        ),
      );
      expect(valid).toBe(!unpublished);
    },
  );

  test("tokens live as long as the test says", async () => {
    keycloak.tokensLive({ access: 7 });
    expect((await signedIn()).tokens.expires_in).toBe(7);
    keycloak.tokensLive({ access: null });
    expect((await signedIn()).tokens).not.toHaveProperty("expires_in");
  });

  test("can be denied", async () => {
    keycloak.deniesSignIn();
    const { query } = await authorize();

    expect(query.get("error")).toBe("access_denied");
    expect(query.has("code")).toBe(false);
  });
});

describe("renewing", () => {
  test("gives a new refresh token each time", async () => {
    const { tokens } = await signedIn();
    const second = await tokensOf(refresh(tokens.refresh_token));
    const third = await tokensOf(refresh(second.refresh_token));

    const all = [tokens, second, third].map((it) => it.refresh_token);
    expect(new Set(all).size).toBe(3);
  });

  test("a refresh token that comes twice ends the session", async () => {
    const { tokens } = await signedIn();
    const second = await tokensOf(refresh(tokens.refresh_token));

    expect(await errorOf(refresh(tokens.refresh_token))).toBe("invalid_grant");
    expect(keycloak.hasSession(PERSON)).toBe(false);
    expect(await errorOf(refresh(second.refresh_token))).toBe("invalid_grant");
  });

  test("a refresh token whose answer is lost is used up", async () => {
    const { tokens } = await signedIn();
    keycloak.answersLost();
    await expect(refresh(tokens.refresh_token)).rejects.toThrow();
    await keycloak.recovers();

    expect(await errorOf(refresh(tokens.refresh_token))).toBe("invalid_grant");
  });

  test("can be refused", async () => {
    const { tokens } = await signedIn();
    keycloak.refusesRefresh();

    expect(await errorOf(refresh(tokens.refresh_token))).toBe("invalid_grant");
  });

  test("is counted, whatever the answer is", async () => {
    const { tokens } = await signedIn();
    expect(keycloak.renewals(PERSON)).toBe(0);

    await refresh(tokens.refresh_token);
    await refresh(tokens.refresh_token);
    keycloak.unavailable();
    await refresh(tokens.refresh_token);
    keycloak.answersLost();
    await expect(refresh(tokens.refresh_token)).rejects.toThrow();
    await keycloak.recovers();
    keycloak.changesSecret();
    await refresh(tokens.refresh_token);

    expect(keycloak.renewals(PERSON)).toBe(5);
    expect(keycloak.renewals({ ...PERSON, subject: "person-b" })).toBe(0);
  });

  test("can be held, once", async () => {
    const { tokens } = await signedIn();
    const held = keycloak.holdsRenewal();
    let answered = false;
    const first = tokensOf(refresh(tokens.refresh_token)).finally(() => {
      answered = true;
    });
    await held.reached;

    // Everything else is answered meanwhile, another renewal too.
    const { tokens: others } = await signedIn();
    await tokensOf(refresh(others.refresh_token));
    expect(answered).toBe(false);
    expect(keycloak.renewals(PERSON)).toBe(2);

    held.release();
    expect((await first).refresh_token).toBe(keycloak.issued().at(-1));
  });

  test("can be the last that it answers", async () => {
    const { tokens } = await signedIn();
    keycloak.leavesAfterRenewal();

    await tokensOf(refresh(tokens.refresh_token));

    await expect(fetch(`${back}${PATH}/certs`)).rejects.toThrow("fetch failed");
    // A browser still finds the public address.
    await authorize();
    await keycloak.recovers();
    expect((await fetch(`${back}${PATH}/certs`)).status).toBe(200);
  });
});

test("its clock can be ahead, and stays so", async () => {
  const minutes = async () => {
    const { tokens } = await signedIn();
    const { exp } = claimsOf(tokens.id_token);
    return Math.round((Number(exp) - Date.now() / 1000) / 60);
  };
  expect(await minutes()).toBe(5);

  keycloak.movesClock(11 * 60_000);
  expect(await minutes()).toBe(16);
  await keycloak.reset();
  keycloak.signsIn(PERSON);
  keycloak.movesClock(11 * 60_000);

  expect(await minutes()).toBe(27);
});

describe("signing out", () => {
  const revoke = (token: string, origin?: string) =>
    post("revoke", { token }, origin);

  test("a revocation ends the session, and nothing is asked", async () => {
    const { cookie, tokens } = await signedIn();
    expect(keycloak.revoked()).toEqual([]);
    expect((await revoke(tokens.refresh_token)).status).toBe(200);
    expect(keycloak.revoked()).toEqual([tokens.refresh_token]);

    expect(keycloak.hasSession(PERSON)).toBe(false);
    const response = await signOut(cookie);
    expect(response.headers.get("location")).toBe(`${PUBLIC_URL}/signed-out`);
  });

  test("a session that another application shares needs an answer", async () => {
    keycloak.sharesSession(PERSON);
    const { cookie, tokens } = await signedIn();
    await revoke(tokens.refresh_token);

    const page = await signOut(cookie);
    expect(page.status).toBe(200);
    expect(await page.text()).toContain("Do you want to log out?");
    expect(keycloak.hasSession(PERSON)).toBe(true);

    await fetch(`${front}${PATH}/logout/logout-confirm`, {
      method: "POST",
      redirect: "manual",
      headers: { cookie },
      body: new URLSearchParams({ back: `${PUBLIC_URL}/signed-out` }),
    });
    expect(keycloak.hasSession(PERSON)).toBe(false);
  });

  test("a revocation at the public address is a mistake", async () => {
    const { tokens } = await signedIn();
    const response = await revoke(tokens.refresh_token, front);

    expect(response.status).toBe(501);
    expect(() => {
      keycloak.check();
    }).toThrow(
      `POST ${PATH}/revoke at the public address: nothing is served there`,
    );
  });

  test("an id_token_hint is a mistake", async () => {
    await signOut("", { id_token_hint: "a-token" });

    expect(() => {
      keycloak.check();
    }).toThrow("id_token_hint");
  });
});

describe("what it is asked wrongly", () => {
  test.each([
    ["client_id", "another"],
    ["scope", "openid"],
    ["redirect_uri", "http://127.0.0.1:3000/elsewhere"],
    ["code_challenge_method", "plain"],
    ["code_challenge", "short"],
    ["nonce", ""],
    ["state", ""],
  ])("a sign-in with the %s %j", async (name, value) => {
    const { response } = await authorize("", { [name]: value });

    expect(response.status).toBe(501);
    expect(() => {
      keycloak.check();
    }).toThrow(name);
    // It is said once.
    keycloak.check();
  });

  test("another verifier", async () => {
    const { query } = await authorize();
    await exchange(query.get("code"), { code_verifier: "w".repeat(43) });

    expect(() => {
      keycloak.check();
    }).toThrow("code_verifier");
  });

  test("another secret, unless the test has changed it", async () => {
    const { query } = await authorize();
    await exchange(query.get("code"), { client_secret: "guessed" });
    expect(() => {
      keycloak.check();
    }).toThrow(/^(?!.*guessed).*client_secret is wrong/);

    keycloak.changesSecret();
    expect(await errorOf(exchange(query.get("code")))).toBe("invalid_client");
  });

  test("a sign-in before the test has said where portled-ui is", async () => {
    const early = await StandInKeycloak.start();
    early.signsIn(PERSON);
    const query = "client_id=portled-ui&response_type=code";
    await fetch(
      `${early.issuer}/protocol/openid-connect/auth?${query}&scope=openid+profile`,
    );

    await expect(early.stop()).rejects.toThrow(
      "the test didn't say where portled-ui is",
    );
  });
});

describe("failures", () => {
  const discover = () =>
    fetch(`${back}/realms/portled/.well-known/openid-configuration`, {
      signal: AbortSignal.timeout(300),
    });

  test("it is away, and comes back on the same ports", async () => {
    await keycloak.refuseConnections();
    await expect(discover()).rejects.toThrow("fetch failed");
    await keycloak.recovers();
    expect((await discover()).status).toBe(200);
  });

  test("it answers 503", async () => {
    keycloak.unavailable();
    expect((await discover()).status).toBe(503);
  });

  test("it never answers", async () => {
    keycloak.hangs();
    await expect(discover()).rejects.toThrow("timeout");
    await keycloak.recovers();
    expect((await discover()).status).toBe(200);
  });

  test("reset takes back what a test changed", async () => {
    keycloak.changesSecret();
    keycloak.namesIssuer("http://elsewhere.example");
    await keycloak.refuseConnections();
    await keycloak.reset();
    keycloak.signsIn(PERSON);

    expect(await (await discover()).json()).toMatchObject({
      issuer: keycloak.issuer,
    });
    await signedIn();
  });
});
