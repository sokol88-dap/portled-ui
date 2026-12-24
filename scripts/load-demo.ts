// Loads the made-up portfolio of the approved screens (docs/mockups/screens.html) for whoever approves the address that
// it prints (docs/operations.md, "The demo portfolio"). It signs in for itself, and is no part of the server.

import { randomUUID } from "node:crypto";

import * as client from "openid-client";

import type { Decimal } from "../app/amounts/amount";
import type { Calls, ErrorEnvelope } from "../app/contract/api";
import type { BusinessDate } from "../app/dates/business-date";

/** The variables of the server, and where portled-api's stack is on this PC. */
const API = given("PORTLED_UI_API_URL", "http://127.0.0.1:8000");
const ISSUER = given(
  "PORTLED_UI_OIDC__ISSUER",
  "http://localhost:8080/realms/portled",
);
/** In milliseconds, for each answer. */
const LONGEST_WAIT = 30_000;

/** The calls that make something new. */
type Creating =
  | "POST /institutions"
  | "POST /accounts"
  | "POST /assets"
  | "POST /balance-snapshots"
  | "POST /operations"
  | "POST /quotes";

/** An empty value counts as none, as for the server. */
function given(name: string, fallback: string): string {
  const value = process.env[name];
  return value === undefined || value === "" ? fallback : value;
}

/** What a request holds, with amounts and dates as they are written here. The ledger checks them. */
type Written<T> = T extends Decimal | BusinessDate
  ? string
  : T extends object
    ? { [Key in keyof T]: Written<T[Key]> }
    : T;

/** Its message is for whoever runs this, and quotes no answer. */
class Problem extends Error {}

/** The ledger, for the person who approved the code. The token stays in here. */
class Ledger {
  readonly #token: string;

  constructor(token: string) {
    this.#token = token;
  }

  accounts(): Promise<Calls["GET /accounts"]["answers"][200]> {
    return this.#ask("GET", "/accounts");
  }

  /** The ID of each currency that an account of the person declares. */
  async currencies(): Promise<(code: string) => string> {
    const assets = await this.#ask<Calls["GET /assets"]["answers"][200]>(
      "GET",
      "/assets?class=fiat",
    );
    return (code) => {
      const asset = assets.find(({ fiat_code }) => fiat_code === code);
      if (asset === undefined)
        throw new Problem(`The ledger knows no ${code} of this person.`);
      return asset.id;
    };
  }

  /** The ID of what it made. */
  async create<C extends Creating>(
    call: C,
    body: Written<Calls[C]["body"]>,
  ): Promise<string> {
    const { id } = await this.#ask<{ id: string }>(
      "POST",
      call.replace("POST ", ""),
      body,
    );
    return id;
  }

  async changeAccount(
    id: string,
    changes: Written<Calls["PATCH /accounts/{account_id}"]["body"]>,
  ): Promise<void> {
    await this.#ask("PATCH", `/accounts/${id}`, changes);
  }

  async #ask<Answer>(
    method: "GET" | "POST" | "PATCH",
    path: string,
    body?: object,
  ): Promise<Answer> {
    const call = `${method} ${path}`;
    let answer: Response;
    let content: unknown;
    try {
      answer = await fetch(`${API}/api/v1${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${this.#token}`,
          ...(body && { "Content-Type": "application/json" }),
          ...(call === "POST /operations" && {
            "Idempotency-Key": randomUUID(),
          }),
        },
        ...(body && { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(LONGEST_WAIT),
      });
      content = await answer.json();
    } catch {
      throw new Problem(`${API} gave no answer to ${call} that can be used.`);
    }
    if (!answer.ok)
      throw new Problem(
        `The ledger refused ${call} with ${answer.status}: ${reasonsOf(content)}.`,
      );
    // The contract's word for what the call answers.
    return content as Answer;
  }
}

/** The reason and those of the fields, and never the words of the message. */
function reasonsOf(content: unknown): string {
  // A refusal is the envelope of the contract, unless a proxy gave it.
  const { error } = content as Partial<ErrorEnvelope>;
  if (error === undefined) return "no reason given";
  const fields = error.fields.map(({ path, reason }) => `${path} ${reason}`);
  return [error.reason, ...fields].join(", ");
}

/** An access token of the person, by the device grant: they approve it in a browser, which may run anywhere. */
async function signIn(): Promise<string> {
  const keycloak = await client
    .discovery(new URL(ISSUER), "portled-cli", undefined, client.None(), {
      // This release is plain HTTP on one PC, as in app/.server/identity/keycloak.ts.
      execute: [
        client.allowInsecureRequests,
        client.enableNonRepudiationChecks,
      ],
    })
    .catch(() => {
      throw new Problem(`Keycloak didn't answer at ${ISSUER}.`);
    });
  try {
    const device = await client.initiateDeviceAuthorization(keycloak, {});
    console.log(
      "Open this address, and sign in as the person who gets the demo portfolio:",
    );
    console.log(device.verification_uri_complete ?? device.verification_uri);
    const { access_token } = await client.pollDeviceAuthorizationGrant(
      keycloak,
      device,
    );
    return access_token;
  } catch (error) {
    // Its cause may be a whole answer, with the tokens in it.
    const why =
      error instanceof client.ResponseBodyError ? ` (${error.error})` : "";
    throw new Problem(`Keycloak gave no token${why}.`);
  }
}

/** One after the other, so that the ledger has them in this order each time. */
async function load(ledger: Ledger): Promise<void> {
  const bankA = await ledger.create("POST /institutions", {
    name: "Bank A",
    type: "bank",
    country: "GE",
  });
  const brokerC = await ledger.create("POST /institutions", {
    name: "Broker C",
    type: "broker",
    country: "RU",
  });
  const brokerD = await ledger.create("POST /institutions", {
    name: "Broker D",
    type: "broker",
    country: "RU",
  });
  const pensionP = await ledger.create("POST /institutions", {
    name: "Pension fund P",
    type: "pension_provider",
    country: "RU",
  });
  const bankE = await ledger.create("POST /institutions", {
    name: "Bank E",
    type: "bank",
    country: "CA",
  });

  const current = await ledger.create("POST /accounts", {
    institution_id: bankA,
    kind: "bank",
    label: "Current",
    tracking_mode: "ledger",
    currencies: ["GEL", "USD"],
  });
  const deposit = await ledger.create("POST /accounts", {
    institution_id: bankA,
    kind: "term_deposit",
    label: "Deposit 41",
    tracking_mode: "ledger",
    currencies: ["GEL"],
    opened_on: "2026-10-02",
  });
  await ledger.changeAccount(deposit, {
    terms: {
      effective_on: "2026-10-02",
      rate: "4.00",
      rate_unit: "percent_per_year",
      maturity_on: "2027-10-02",
      early_withdrawal: "not_allowed",
    },
  });
  const sharesAtC = await ledger.create("POST /accounts", {
    institution_id: brokerC,
    kind: "brokerage",
    label: "Shares",
    tracking_mode: "ledger",
  });
  const sharesAtD = await ledger.create("POST /accounts", {
    institution_id: brokerD,
    kind: "brokerage",
    label: "Shares",
    tracking_mode: "ledger",
  });
  const pension = await ledger.create("POST /accounts", {
    institution_id: pensionP,
    kind: "pension",
    label: "Savings plan",
    tracking_mode: "snapshot",
    currencies: ["RUB"],
  });
  const wallet = await ledger.create("POST /accounts", {
    kind: "wallet",
    label: "Wallet 1",
    tracking_mode: "ledger",
  });
  const canada = await ledger.create("POST /accounts", {
    institution_id: bankE,
    kind: "bank",
    label: "Savings",
    tracking_mode: "ledger",
    currencies: ["CAD"],
  });

  const share = await ledger.create("POST /assets", {
    class: "security",
    name: "Example Co",
    identifiers: [
      { scheme: "ticker", value: "EXCO", exchange: "EXAMPLE EXCHANGE" },
    ],
  });
  const ether = await ledger.create("POST /assets", {
    class: "crypto",
    name: "Ether",
    identifiers: [],
  });
  const currency = await ledger.currencies();
  const [gel, usd, rub, cad] = [
    currency("GEL"),
    currency("USD"),
    currency("RUB"),
    currency("CAD"),
  ];

  for (const opening of [
    { account_id: current, asset_id: usd, quantity: "1000.00" },
    { account_id: current, asset_id: gel, quantity: "0.00" },
    {
      account_id: sharesAtC,
      asset_id: share,
      quantity: "600",
      blocked: "200",
    },
    { account_id: sharesAtD, asset_id: share, quantity: "400" },
    { account_id: wallet, asset_id: ether, quantity: "0.995" },
    { account_id: canada, asset_id: cad, quantity: "3400.00" },
  ])
    await ledger.create("POST /balance-snapshots", {
      ...opening,
      purpose: "opening",
      observed_on: "2026-09-30",
      source: "manual",
    });

  await ledger.create("POST /operations", {
    type: "fx",
    debit: {
      account_id: current,
      asset_id: usd,
      amount: "1000.00",
      booked_on: "2026-10-01",
    },
    credit: {
      account_id: current,
      asset_id: gel,
      amount: "2700.00",
      booked_on: "2026-10-01",
    },
  });
  await ledger.create("POST /operations", {
    type: "transfer",
    from_account_id: current,
    to_account_id: deposit,
    asset_id: gel,
    quantity: "2000.00",
    sent_on: "2026-10-02",
    received_on: "2026-10-02",
  });
  await ledger.create("POST /operations", {
    type: "interest",
    account_id: deposit,
    asset_id: gel,
    net_amount: "20.00",
    booked_on: "2026-10-31",
  });

  for (const statement of [
    {
      account_id: pension,
      asset_id: rub,
      quantity: "78000.00",
      observed_on: "2026-09-30",
    },
    {
      account_id: current,
      asset_id: gel,
      quantity: "700.00",
      observed_on: "2026-10-31",
    },
    // The ledger has none. The approved screen of the account shows this difference.
    {
      account_id: current,
      asset_id: usd,
      quantity: "5.00",
      observed_on: "2026-10-31",
    },
    {
      account_id: deposit,
      asset_id: gel,
      quantity: "2020.00",
      observed_on: "2026-10-31",
    },
  ])
    await ledger.create("POST /balance-snapshots", {
      ...statement,
      purpose: "statement",
      source: "statement",
    });

  // None for the Canadian dollar, so the total is partial.
  for (const quote of [
    {
      asset_id: usd,
      quote_currency: "GEL",
      quoted_on: "2026-10-31",
      price: "2.70",
    },
    {
      asset_id: usd,
      quote_currency: "RUB",
      quoted_on: "2026-10-31",
      price: "90.00",
    },
    {
      asset_id: share,
      quote_currency: "RUB",
      quoted_on: "2026-10-30",
      price: "1350.00",
    },
    {
      asset_id: ether,
      quote_currency: "USD",
      quoted_on: "2026-09-12",
      price: "3000.00",
    },
  ])
    await ledger.create("POST /quotes", { ...quote, source: "manual" });
}

try {
  const ledger = new Ledger(await signIn());
  if ((await ledger.accounts()).length > 0)
    throw new Problem("This person has accounts already. Nothing was loaded.");
  await load(ledger).catch((error: unknown) => {
    // Nothing deletes what is recorded.
    console.error("The portfolio is incomplete. Load it for another person.");
    throw error;
  });
  console.log("The demo portfolio is loaded. Look at 31 October 2026.");
} catch (error) {
  // Of anything unexpected only the kind, because it may hold an answer.
  console.error(
    error instanceof Problem
      ? error.message
      : `Failed with an unexpected ${error instanceof Error ? error.name : "error"}.`,
  );
  process.exitCode = 1;
}
