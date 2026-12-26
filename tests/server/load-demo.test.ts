// The script that loads the demo portfolio, as a process of its own, against the stand-in for portled-api. That the
// real services take it is for the end-to-end test.

import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { text } from "node:stream/consumers";

import { afterAll, afterEach, beforeAll, expect, test } from "vitest";

import { format } from "../../app/amounts/amount";
import type {
  Account,
  NewAccount,
  NewAsset,
  NewInstitution,
  QuoteRequest,
  SnapshotRequest,
} from "../../app/contract/api";
import { now } from "../../app/dates/timestamp";
import { ACCOUNT, day, portfolio } from "../support/portfolio";
import { StandInApi } from "../support/stand-in-api";

const DEVICE_CODE = "made-up-device-code";
const ADDRESS = "http://keycloak.example/device?user_code=ABCD-EFGH";
const ID = "0193a6d0-0000-7000-8000-000000000099";

let api: StandInApi;
let keycloak: Server;
let issuer: string;
/** What the token endpoint answers once the person has approved the code. */
let tokens: object;
let people = 0;

beforeAll(async () => {
  api = await StandInApi.start();
  keycloak = deviceGrant();
  keycloak.listen(0, "127.0.0.1");
  await once(keycloak, "listening");
  issuer = `http://127.0.0.1:${(keycloak.address() as AddressInfo).port}/realms/portled`;
});

afterEach(() => {
  api.check();
});

afterAll(async () => {
  keycloak.close();
  await api.stop();
});

/** The part of Keycloak that the script needs: the grant for a program that opens no browser itself. */
function deviceGrant(): Server {
  let waits = false;
  return createServer((request, response) => {
    const answer = (status: number, body: object) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    void text(request).then((content) => {
      const sent = new URLSearchParams(content);
      if (request.url?.endsWith("/.well-known/openid-configuration")) {
        answer(200, {
          issuer,
          device_authorization_endpoint: `${issuer}/device`,
          token_endpoint: `${issuer}/token`,
          jwks_uri: `${issuer}/certs`,
        });
      } else if (sent.get("client_id") !== "portled-cli") {
        answer(401, { error: "invalid_client" });
      } else if (request.url?.endsWith("/device")) {
        waits = true;
        answer(200, {
          device_code: DEVICE_CODE,
          user_code: "ABCD-EFGH",
          verification_uri: "http://keycloak.example/device",
          verification_uri_complete: ADDRESS,
          expires_in: 600,
          interval: 0.01,
        });
      } else if (sent.get("device_code") !== DEVICE_CODE) {
        answer(400, { error: "invalid_grant" });
      } else if (waits) {
        // The person hasn't approved it yet when the script asks for the first time.
        waits = false;
        answer(400, { error: "authorization_pending" });
      } else answer(200, tokens);
    });
  });
}

/** A new person, who approves the code and has nothing recorded, and their access token. */
function newcomer(): { person: string; token: string } {
  const person = `newcomer-${people++}`;
  const part = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const token = `${part({ alg: "none" })}.${part({ sub: person })}.c2lnbmF0dXJl`;
  tokens = {
    access_token: token,
    token_type: "Bearer",
    expires_in: 300,
    refresh_token: "made-up-refresh-token",
  };

  const known = portfolio();
  const ledger = api.for(person);
  /** With the ID that it has in the portfolio. What isn't in it is a mistake of the script. */
  const found = <T>(list: T[], isIt: (one: T) => boolean): T => {
    const one = list.find(isIt);
    if (one === undefined) throw new Error("the portfolio has none like it");
    return one;
  };
  ledger.answers("GET /accounts", []);
  ledger.answers("GET /assets", ({ query }) =>
    known.assets.filter((it) => it.class === query.class),
  );
  // The stand-in has checked each of these bodies against the contract.
  ledger.answers("POST /institutions", ({ body }) =>
    found(
      known.institutions,
      (it) => it.name === (body as NewInstitution).name,
    ),
  );
  ledger.answers("POST /accounts", ({ body }) => {
    const { label, institution_id = null } = body as NewAccount;
    return found(
      known.accounts,
      (it) => it.label === label && it.institution_id === institution_id,
    );
  });
  ledger.answers("PATCH /accounts/{account_id}", ({ path }) =>
    found(known.accounts, (it) => it.id === path.account_id),
  );
  ledger.answers("POST /assets", ({ body }) =>
    found(known.assets, (it) => it.name === (body as NewAsset).name),
  );
  ledger.answers("POST /balance-snapshots", ({ body }) => ({
    id: ID,
    available: null,
    blocked: null,
    restricted: null,
    in_transit: null,
    document_date: null,
    supersedes_id: null,
    reason: null,
    active: true,
    reconciliation: null,
    evidence: [],
    // The demo portfolio names each asset by its ID.
    ...(body as SnapshotRequest & { asset_id: string }),
  }));
  ledger.answers("POST /operations", ({ body }) => ({
    id: ID,
    type: (body as { type: string }).type,
    occurred_on: day("2026-10-01"),
    revision: 1,
    status: "active",
    movements: [],
  }));
  ledger.answers("POST /quotes", ({ body }) => ({
    id: ID,
    recorded_at: now(),
    ...(body as QuoteRequest & { asset_id: string }),
  }));
  return { person, token };
}

async function load(): Promise<{ code: number | null; output: string }> {
  const script = spawn(process.execPath, ["scripts/load-demo.ts"], {
    cwd: join(import.meta.dirname, "../.."),
    env: { PORTLED_UI_API_URL: api.url, PORTLED_UI_OIDC__ISSUER: issuer },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const [stdout, stderr, [code]] = await Promise.all([
    text(script.stdout),
    text(script.stderr),
    once(script, "close") as Promise<[number | null]>,
  ]);
  return { code, output: stdout + stderr };
}

const sentTo = (person: string, call: string) =>
  api.requests(person).filter((request) => request.call === call);
const bodies = <T>(person: string, call: string) =>
  sentTo(person, call).map(({ body }) => body as T);

test("loads the portfolio that the other layers have", async () => {
  const { person } = newcomer();
  const { code, output } = await load();
  expect({ code, output }).toMatchObject({ code: 0 });
  expect(output).toContain(ADDRESS);

  const { institutions, accounts, assets, holdings } = portfolio();
  expect(bodies(person, "POST /institutions")).toEqual(
    institutions.map(({ name, type, country }) => ({ name, type, country })),
  );
  const facts = (it: NewAccount | Account) => ({
    institution_id: it.institution_id ?? null,
    kind: it.kind,
    label: it.label,
    tracking_mode: it.tracking_mode,
    currencies: it.currencies?.toSorted() ?? [],
    opened_on: it.opened_on ?? null,
  });
  expect(bodies<NewAccount>(person, "POST /accounts").map(facts)).toEqual(
    accounts.map(facts),
  );
  expect(bodies(person, "POST /assets")).toEqual(
    assets
      .filter((it) => it.class !== "fiat")
      .map(({ class: kind, name, identifiers }) => ({
        class: kind,
        name,
        identifiers,
      })),
  );
  const deposit = accounts.find(({ id }) => id === ACCOUNT.deposit);
  const [changed, ...others] = sentTo(person, "PATCH /accounts/{account_id}");
  expect(others).toEqual([]);
  expect(changed?.path).toEqual({ account_id: ACCOUNT.deposit });
  expect(changed?.body).toEqual({
    terms: { ...deposit?.terms, rate: "4.00" },
  });

  // Where nothing happens afterwards, the balance that it starts with is what is held.
  const balances = bodies<SnapshotRequest>(person, "POST /balance-snapshots");
  const untouched = (id: string) =>
    id !== ACCOUNT.current && id !== ACCOUNT.deposit;
  const amount = (it: Parameters<typeof format>[0] | null | undefined) =>
    it ? format(it) : "0";
  expect(
    balances
      .filter(({ account_id }) => untouched(account_id))
      .map((it) => [
        it.account_id,
        it.asset_id,
        amount(it.quantity),
        amount(it.blocked),
      ])
      .sort(),
  ).toEqual(
    holdings
      .flatMap(({ holder, asset_id, quantity, availability }) =>
        holder.kind === "account" && untouched(holder.account_id)
          ? [
              [
                holder.account_id,
                asset_id,
                amount(quantity),
                amount(availability?.blocked),
              ],
            ]
          : [],
      )
      .sort(),
  );
});

test("gives each operation a key of its own", async () => {
  const { person } = newcomer();
  await load();
  const keys = sentTo(person, "POST /operations").map(
    ({ headers }) => headers["idempotency-key"],
  );
  expect(keys).toHaveLength(3);
  for (const key of keys) expect(key).toMatch(/^[0-9a-f-]{36}$/);
  expect(new Set(keys).size).toBe(keys.length);
});

test("loads nothing for a person who has accounts", async () => {
  const { person } = newcomer();
  api.for(person).answers("GET /accounts", portfolio().accounts.slice(0, 1));
  const { code, output } = await load();
  expect(code).toBe(1);
  expect(output).toContain("has accounts already");
  expect(api.requests(person).map(({ call }) => call)).toEqual([
    "GET /accounts",
  ]);
});

test("says which call was refused and why, and that the portfolio is incomplete", async () => {
  const { person } = newcomer();
  api.for(person).refuses("POST /balance-snapshots", 422, "validation_error", {
    fields: [{ path: "quantity", reason: "invalid_decimal" }],
  });
  const { code, output } = await load();
  expect(code).toBe(1);
  expect(output).toContain(
    "POST /balance-snapshots with 422: validation_error, quantity invalid_decimal",
  );
  expect(output).toContain("incomplete");
  expect(output).not.toContain("Only for whoever reads the log");
});

test.each<[string, string, (person: string) => void]>([
  ["loads", "is loaded", () => undefined],
  [
    "gets a refusal",
    "GET /accounts with 401: invalid_token",
    (person) => {
      api.for(person).refuses("GET /accounts", 401, "invalid_token");
    },
  ],
  [
    "gets no JSON",
    "no answer to GET /accounts that can be used",
    (person) => {
      api.for(person).sends("GET /accounts", 200, "no JSON");
    },
  ],
  [
    "loses the connection",
    "no answer to GET /accounts that can be used",
    () => {
      api.closeAfterRequest("GET /accounts");
    },
  ],
  // The error of the library holds the whole answer.
  [
    "gets an answer of Keycloak that the library refuses",
    "Keycloak gave no token",
    () => {
      tokens = { ...tokens, token_type: 5 };
    },
  ],
])("prints no token when it %s", async (_case, expected, prepare) => {
  const { person, token } = newcomer();
  prepare(person);
  const { output } = await load();
  expect(output).toContain(expected);
  for (const secret of [token, DEVICE_CODE, "made-up-refresh-token"])
    expect(output).not.toContain(secret);
});
