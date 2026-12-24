// The made-up portfolio of the approved screens (docs/testing.md, "portled-api"). A test starts from it, changes what it
// is about, and has the stand-in answer with it. Nothing here is calculated: every number is written down.

import type { Decimal } from "../../app/amounts/amount";
import type {
  Account,
  Asset,
  Availability,
  Institution,
  Position,
  Settings,
} from "../../app/contract/api";
import {
  type BusinessDate,
  isCalendarDate,
} from "../../app/dates/business-date";
import type { StandInApi } from "./stand-in-api";

export interface Portfolio {
  settings: Settings;
  institutions: Institution[];
  accounts: Account[];
  assets: Asset[];
  /** What is held on the day that is asked for, whichever that is. */
  positions: Position[];
}

export function day(written: string): BusinessDate {
  if (!isCalendarDate(written)) throw new Error(`${written} is no date`);
  return written;
}

/** As the API writes a quantity. The brand is the API's to give, and this stands in for it. */
const amount = (written: string) => written as Decimal;

const id = (number: number) =>
  `0193a6d0-0000-7000-8000-${`${number}`.padStart(12, "0")}`;

const INSTITUTION = {
  bankA: id(1),
  brokerC: id(2),
  brokerD: id(3),
  pensionP: id(4),
  bankE: id(5),
} as const;
export const ACCOUNT = {
  current: id(11),
  deposit: id(12),
  brokerC: id(13),
  brokerD: id(14),
  pension: id(15),
  wallet: id(16),
  canada: id(17),
} as const;
export const ASSET = {
  gel: id(21),
  usd: id(22),
  rub: id(23),
  cad: id(24),
  share: id(25),
  ether: id(26),
} as const;

/** What somebody has who has just come: the ledger's own settings, and nothing else. */
export function nothing(): Portfolio {
  return {
    settings: {
      display_currency: "USD",
      goal_currency: "USD",
      spending_currency: null,
      spending_country: null,
      allow_cloud_processing: false,
    },
    institutions: [],
    accounts: [],
    assets: [],
    positions: [],
  };
}

/** A new one each time, so that a test may change it. */
export function portfolio(): Portfolio {
  return {
    settings: {
      ...nothing().settings,
      spending_currency: "GEL",
      spending_country: "GE",
    },
    institutions: [
      institution(INSTITUTION.bankA, "Bank A", "bank", "GE"),
      institution(INSTITUTION.brokerC, "Broker C", "broker", "RU"),
      institution(INSTITUTION.brokerD, "Broker D", "broker", "RU"),
      institution(
        INSTITUTION.pensionP,
        "Pension fund P",
        "pension_provider",
        "RU",
      ),
      institution(INSTITUTION.bankE, "Bank E", "bank", "CA"),
    ],
    accounts: [
      account(ACCOUNT.current, "Current", {
        institution_id: INSTITUTION.bankA,
        currencies: ["GEL", "USD"],
      }),
      account(ACCOUNT.deposit, "Deposit 41", {
        institution_id: INSTITUTION.bankA,
        kind: "term_deposit",
        currencies: ["GEL"],
        opened_on: day("2026-10-02"),
        terms: {
          effective_on: day("2026-10-02"),
          rate: amount("4.00000000"),
          rate_unit: "percent_per_year",
          maturity_on: day("2027-10-02"),
          early_withdrawal: "not_allowed",
        },
      }),
      account(ACCOUNT.brokerC, "Shares", {
        institution_id: INSTITUTION.brokerC,
        kind: "brokerage",
      }),
      account(ACCOUNT.brokerD, "Shares", {
        institution_id: INSTITUTION.brokerD,
        kind: "brokerage",
      }),
      account(ACCOUNT.pension, "Savings plan", {
        institution_id: INSTITUTION.pensionP,
        kind: "pension",
        tracking_mode: "snapshot",
        currencies: ["RUB"],
      }),
      account(ACCOUNT.wallet, "Wallet 1", { kind: "wallet" }),
      account(ACCOUNT.canada, "Savings", {
        institution_id: INSTITUTION.bankE,
        currencies: ["CAD"],
      }),
    ],
    assets: [
      currency(ASSET.gel, "GEL", "Lari"),
      currency(ASSET.usd, "USD", "US Dollar"),
      currency(ASSET.rub, "RUB", "Russian Ruble"),
      currency(ASSET.cad, "CAD", "Canadian Dollar"),
      {
        id: ASSET.share,
        class: "security",
        name: "Example Co",
        fiat_code: null,
        identifiers: [
          { scheme: "ticker", value: "EXCO", exchange: "EXAMPLE EXCHANGE" },
        ],
      },
      {
        id: ASSET.ether,
        class: "crypto",
        name: "Ether",
        fiat_code: null,
        identifiers: [],
      },
    ],
    positions: [
      held(ACCOUNT.current, ASSET.gel, "700.000000000000000000"),
      held(ACCOUNT.current, ASSET.usd, "0.000000000000000000"),
      held(ACCOUNT.deposit, ASSET.gel, "2020.000000000000000000", {
        available: "0",
        contractually_restricted: "2020.000000000000000000",
      }),
      held(ACCOUNT.brokerC, ASSET.share, "600.000000000000000000", {
        available: "400.000000000000000000",
        blocked: "200.000000000000000000",
      }),
      held(ACCOUNT.brokerD, ASSET.share, "400.000000000000000000"),
      {
        ...held(ACCOUNT.pension, ASSET.rub, "78000.000000000000000000", {
          available: "0",
          pension_restricted: "78000.000000000000000000",
        }),
        observation: observation("2026-09-30"),
      },
      held(ACCOUNT.wallet, ASSET.ether, "0.995000000000000000"),
      held(ACCOUNT.canada, ASSET.cad, "3400.000000000000000000"),
    ],
  };
}

/** A holding that is anchored at the ledger. All of it is available, unless the test says otherwise. */
export function held(
  account_id: string,
  asset_id: string,
  quantity: string,
  parts: Partial<Record<keyof Availability, string>> = {},
): Position {
  return {
    holder: { kind: "account", account_id },
    asset_id,
    quantity: amount(quantity),
    availability: {
      available: amount(parts.available ?? quantity),
      blocked: amount(parts.blocked ?? "0"),
      contractually_restricted: amount(parts.contractually_restricted ?? "0"),
      pension_restricted: amount(parts.pension_restricted ?? "0"),
      in_transit: amount(parts.in_transit ?? "0"),
    },
    history_status: "anchored",
    observation: null,
  };
}

/** The balance of a statement that a snapshot-mode account reports. */
export function observation(
  observed_on: string,
): NonNullable<Position["observation"]> {
  return {
    id: id(31),
    observed_on: day(observed_on),
    document_date: null,
    source: "statement",
  };
}

/** Whom the ledger answers with a portfolio from now on. */
export function holds(
  api: StandInApi,
  { subject }: { subject: string },
  { settings, institutions, accounts, assets, positions }: Portfolio,
): void {
  const person = api.for(subject);
  person.answers("GET /settings", settings);
  person.answers("GET /institutions", institutions);
  person.answers("GET /accounts", accounts);
  person.answers("GET /assets", ({ query }) =>
    assets.filter(
      (it) => query.class === undefined || it.class === query.class,
    ),
  );
  person.answers("GET /positions", ({ query }) => ({
    as_of: day(query.as_of ?? ""),
    positions,
  }));
}

function institution(
  id: string,
  name: string,
  type: Institution["type"],
  country: string,
): Institution {
  return { id, name, type, country };
}

function account(
  id: string,
  label: string,
  more: Partial<Account> = {},
): Account {
  return {
    id,
    institution_id: null,
    kind: "bank",
    label,
    tracking_mode: "ledger",
    currencies: [],
    custody_country: null,
    opened_on: null,
    closed_on: null,
    allow_negative: false,
    status: "open",
    terms: null,
    ...more,
  };
}

function currency(id: string, fiat_code: string, name: string): Asset {
  return { id, class: "fiat", name, fiat_code, identifiers: [] };
}
