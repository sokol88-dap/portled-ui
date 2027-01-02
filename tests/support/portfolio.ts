// The made-up portfolio of the approved screens (docs/testing.md, "portled-api"). A test starts from it, changes what it
// is about, and has the stand-in answer with it. Nothing here is calculated: every number is written down.

import type { Decimal } from "../../app/amounts/amount";
import type {
  Account,
  Asset,
  Availability,
  BalanceSnapshot,
  Country,
  Currency,
  GroupBy,
  Institution,
  Leg,
  LotHolding,
  Operation,
  OperationDetail,
  OperationType,
  PortfolioSummary,
  Quote,
  QuoteUsed,
  RecordEvidence,
  Revision,
  Settings,
  SummaryGroup,
  SummaryHolding,
} from "../../app/contract/api";
import {
  type BusinessDate,
  isCalendarDate,
} from "../../app/dates/business-date";
import type { Timestamp } from "../../app/dates/timestamp";
import { Refusal, type StandInApi } from "./stand-in-api";

export interface Portfolio {
  settings: Settings;
  institutions: Institution[];
  accounts: Account[];
  assets: Asset[];
  /** What is held on the day that is asked for, whichever that is. */
  holdings: Holding[];
  totals: Totals;
  /** What the summary has in each grouping. */
  groups: Record<GroupBy, SummaryGroup[]>;
  quotes: QuoteUsed[];
  /** What was recorded, as the list of quotes has it. The summary doesn't look at them: a test says what is in use. */
  recordedQuotes: Quote[];
  /**
   * What the ledger lists for an account, the newest first and page by page, by the ID of the account. Without an
   * account it is the list of `""`.
   */
  operations: Record<string, Operation[][]>;
  /** The openings that were ever recorded, also those that another one has replaced. */
  openings: BalanceSnapshot[];
  /** The other balances. A holding names one of them by its ID. */
  statements: BalanceSnapshot[];
  /** What the ledger says of one operation. One that is only in a list was entered by hand, and has no facts here. */
  details: OperationDetail[];
  /** Lot holdings on the chosen date, by `asset_id`. */
  lots?: Record<string, LotHolding[]>;
}

type Totals = Pick<
  PortfolioSummary,
  "known_total" | "available_known_total" | "coverage"
>;

/** A holding of the summary, with its key in each grouping. */
type Holding = Omit<SummaryHolding, "group_key"> & {
  keys: Record<GroupBy, string | null>;
};

/**
 * Some of the API's currencies and countries, as it names them. They are the same for every test: a server asks for them
 * once a day, so all tests on it have what the first one got.
 */
export const CURRENCIES: Currency[] = [
  { code: "CAD", name: "Canadian Dollar", minor_units: 2 },
  { code: "CHF", name: "Swiss Franc", minor_units: 2 },
  { code: "GEL", name: "Lari", minor_units: 2 },
  { code: "JPY", name: "Yen", minor_units: 0 },
  { code: "KWD", name: "Kuwaiti Dinar", minor_units: 3 },
  { code: "RUB", name: "Russian Ruble", minor_units: 2 },
  { code: "USD", name: "US Dollar", minor_units: 2 },
  { code: "XAU", name: "Gold", minor_units: null },
];
/** By code, as the API lists them. Some are of no institution and no account. */
export const COUNTRIES: Country[] = [
  { code: "AD", name: "Andorra" },
  { code: "CA", name: "Canada" },
  { code: "GE", name: "Georgia" },
  { code: "JP", name: "Japan" },
  { code: "RU", name: "Russian Federation" },
  { code: "ZW", name: "Zimbabwe" },
];

export function day(written: string): BusinessDate {
  if (!isCalendarDate(written)) throw new Error(`${written} is no date`);
  return written;
}

/** As the API writes one. The brand is the API's to give, and this stands in for it. */
export const amount = (written: string) => written as Decimal;

const moment = (written: string) => written as Timestamp;

export const id = (number: number) =>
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

/** Where the ledger puts what is held at an account. */
const AT: Record<string, Omit<Holding["keys"], "currency">> = {
  [ACCOUNT.current]: {
    account_kind: "bank",
    institution: INSTITUTION.bankA,
    country: "GE",
  },
  [ACCOUNT.deposit]: {
    account_kind: "term_deposit",
    institution: INSTITUTION.bankA,
    country: "GE",
  },
  [ACCOUNT.brokerC]: {
    account_kind: "brokerage",
    institution: INSTITUTION.brokerC,
    country: "RU",
  },
  [ACCOUNT.brokerD]: {
    account_kind: "brokerage",
    institution: INSTITUTION.brokerD,
    country: "RU",
  },
  [ACCOUNT.pension]: {
    account_kind: "pension",
    institution: INSTITUTION.pensionP,
    country: "RU",
  },
  [ACCOUNT.wallet]: {
    account_kind: "wallet",
    institution: null,
    country: null,
  },
  [ACCOUNT.canada]: {
    account_kind: "bank",
    institution: INSTITUTION.bankE,
    country: "CA",
  },
};
/** The currency that it is priced in. */
const PRICED_IN: Record<string, string> = {
  [ASSET.gel]: "GEL",
  [ASSET.usd]: "USD",
  [ASSET.rub]: "RUB",
  [ASSET.cad]: "CAD",
  [ASSET.share]: "RUB",
  [ASSET.ether]: "USD",
};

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
    holdings: [],
    totals: totals("0.00", "0.00"),
    groups: { country: [], institution: [], account_kind: [], currency: [] },
    quotes: [],
    recordedQuotes: [],
    operations: {},
    openings: [],
    statements: [],
    details: [],
  };
}

/** A new one each time, so that a test may change it. */
export function portfolio(): Portfolio {
  const deposited = operation(42, "transfer", "2026-10-02", [
    leg("transfer_out", ACCOUNT.current, ASSET.gel, "-2000", "2026-10-02"),
    leg("transfer_in", ACCOUNT.deposit, ASSET.gel, "2000", "2026-10-02"),
  ]);
  const moved = operation(44, "transfer", "2026-10-05", [
    leg("transfer_out", ACCOUNT.brokerC, ASSET.share, "-400", "2026-10-05"),
    leg("transit_in", null, ASSET.share, "400", "2026-10-05"),
    leg("transit_out", null, ASSET.share, "-400", "2026-10-07"),
    leg("transfer_in", ACCOUNT.brokerD, ASSET.share, "400", "2026-10-07"),
  ]);
  const exchanged = operation(43, "fx", "2026-10-01", [
    leg("fx_debit", ACCOUNT.current, ASSET.usd, "-1000", "2026-10-01"),
    leg("fx_credit", ACCOUNT.current, ASSET.gel, "2700", "2026-10-01"),
  ]);
  const earned = operation(45, "interest", "2026-10-31", [
    leg("interest", ACCOUNT.deposit, ASSET.gel, "20", "2026-10-31"),
  ]);
  const blocked = operation(46, "restrict", "2026-10-12", [
    leg("restrict", ACCOUNT.brokerC, ASSET.share, "-200", "2026-10-12"),
    leg(
      "restrict",
      ACCOUNT.brokerC,
      ASSET.share,
      "200",
      "2026-10-12",
      "blocked",
    ),
  ]);
  const saved = operation(47, "cash_in", "2026-10-15", [
    leg("cash_in", ACCOUNT.pension, ASSET.rub, "1500", "2026-10-15"),
  ]);
  const paidIn = operation(49, "cash_in", "2026-10-03", [
    leg("cash_in", ACCOUNT.canada, ASSET.cad, "3400", "2026-10-03"),
  ]);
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
    holdings: [
      {
        ...held(ACCOUNT.current, ASSET.gel, "700.000000000000000000", "259.26"),
        statement: statement("2026-10-31", "700", "700", "0"),
      },
      {
        ...held(ACCOUNT.current, ASSET.usd, "0.000000000000000000", "0.00"),
        statement: statement("2026-10-31", "5", "0", "5"),
      },
      {
        ...held(
          ACCOUNT.deposit,
          ASSET.gel,
          "2020.000000000000000000",
          "748.15",
          {
            available_value: "0.00",
            available: "0",
            contractually_restricted: "2020.000000000000000000",
          },
        ),
        statement: statement("2026-10-31", "2020", "2020", "0"),
      },
      held(ACCOUNT.brokerC, ASSET.share, "600.000000000000000000", "9000.00", {
        available_value: "6000.00",
        available: "400.000000000000000000",
        blocked: "200.000000000000000000",
      }),
      held(ACCOUNT.brokerD, ASSET.share, "400.000000000000000000", "6000.00"),
      {
        ...held(
          ACCOUNT.pension,
          ASSET.rub,
          "78000.000000000000000000",
          "866.67",
          {
            available_value: "0.00",
            available: "0",
            pension_restricted: "78000.000000000000000000",
          },
        ),
        observation: observation("2026-09-30"),
      },
      held(ACCOUNT.wallet, ASSET.ether, "0.995000000000000000", "2985.00"),
      // Nobody has entered a rate for it.
      held(ACCOUNT.canada, ASSET.cad, "3400.000000000000000000", null),
    ],
    // From the exact sum, so the three rounded groups come to a cent more.
    totals: totals("19859.07", "15244.26", "partial"),
    groups: {
      country: [
        group("CA", "0.00", "0.00", "partial"),
        group("GE", "1007.41", "259.26"),
        group("RU", "15866.67", "12000.00"),
        group(null, "2985.00", "2985.00"),
      ],
      institution: [
        group(INSTITUTION.bankA, "1007.41", "259.26"),
        group(INSTITUTION.brokerC, "9000.00", "6000.00"),
        group(INSTITUTION.brokerD, "6000.00", "6000.00"),
        group(INSTITUTION.pensionP, "866.67", "0.00"),
        group(INSTITUTION.bankE, "0.00", "0.00", "partial"),
        group(null, "2985.00", "2985.00"),
      ],
      account_kind: [
        group("bank", "259.26", "259.26", "partial"),
        group("brokerage", "15000.00", "12000.00"),
        group("pension", "866.67", "0.00"),
        group("term_deposit", "748.15", "0.00"),
        group("wallet", "2985.00", "2985.00"),
      ],
      currency: [
        group("CAD", "0.00", "0.00", "partial"),
        group("GEL", "1007.41", "259.26"),
        group("RUB", "15866.67", "12000.00"),
        group("USD", "2985.00", "2985.00"),
      ],
    },
    quotes: [
      quote(ASSET.usd, "GEL", "2.70", "2026-10-31"),
      quote(ASSET.usd, "RUB", "90.00", "2026-10-31"),
      quote(ASSET.share, "RUB", "1350.00", "2026-10-30"),
      quote(ASSET.ether, "USD", "3000.00", "2026-09-12"),
    ],
    recordedQuotes: [],
    operations: {
      "": [[earned, saved, blocked, moved, paidIn, deposited, exchanged]],
      [ACCOUNT.current]: [[deposited, exchanged]],
      [ACCOUNT.deposit]: [[earned, deposited]],
      [ACCOUNT.brokerC]: [[blocked, moved]],
      [ACCOUNT.brokerD]: [[moved]],
      [ACCOUNT.pension]: [[saved]],
      [ACCOUNT.canada]: [[paidIn]],
    },
    openings: [
      opening(51, ACCOUNT.current, ASSET.gel, "0", "2026-09-30"),
      opening(52, ACCOUNT.current, ASSET.usd, "1000", "2026-09-30"),
      opening(53, ACCOUNT.brokerC, ASSET.share, "1000", "2026-09-15"),
      opening(54, ACCOUNT.wallet, ASSET.ether, "0.995", "2026-09-12", {
        source: "Export of the wallet",
        evidence: [excerpt("ETH 0.995", { row_start: 2, row_end: 2 })],
      }),
    ],
    statements: [
      recorded("2026-10-31", ACCOUNT.current, ASSET.gel, "700", {
        evidence: [
          excerpt("31.10.2026 Balance 700.00", {
            sheet: "Current GEL",
            cell_range: "A9:C9",
          }),
        ],
      }),
      recorded("2026-10-31", ACCOUNT.current, ASSET.usd, "5"),
      recorded("2026-10-31", ACCOUNT.deposit, ASSET.gel, "2020", {
        evidence: [
          excerpt("31.10.2026 Balance 2020.00", { row_start: 8, row_end: 8 }),
        ],
      }),
      recorded("2026-09-30", ACCOUNT.pension, ASSET.rub, "78000", {
        id: id(31),
        evidence: [excerpt("Savings on 30.09.2026: 78000.00", { page: 2 })],
      }),
    ],
    details: [
      detail(deposited, {
        evidence: [
          excerpt("02.10.2026 Paid in 2000.00", { row_start: 6, row_end: 6 }),
        ],
      }),
      detail(exchanged, {
        evidence: [
          excerpt("01.10.2026 Exchange -1000.00 USD 2700.00 GEL", {
            sheet: "Current GEL",
            cell_range: "A4:F4",
          }),
        ],
      }),
      detail(moved, {
        evidence: [excerpt("EXCO 400 units to Broker D", { page: 3 })],
      }),
      detail(earned, {
        evidence: [
          excerpt("31.10.2026 Interest 20.00", { row_start: 7, row_end: 7 }),
        ],
      }),
      detail(blocked, {
        evidence: [excerpt("EXCO 200 blocked", { page: 1 })],
      }),
      detail(saved),
      detail(paidIn, {
        evidence: [
          excerpt("Oct 3 Deposit 3400.00", { row_start: 2, row_end: 3 }),
        ],
      }),
    ],
  };
}

/** One of an account's list. Without legs it is a voided one, of which the ledger gives no more than type and day. */
export function operation(
  /** Its place among all IDs. 41 is the transfer of `onItsWay`. */
  number: number,
  type: OperationType,
  occurred_on: string,
  legs: readonly Omit<Leg, "leg_no">[] | null,
): Operation {
  return {
    id: id(number),
    type,
    status: legs === null ? "voided" : "active",
    revision: legs === null ? 2 : 1,
    occurred_on: day(occurred_on),
    movements: (legs ?? []).map((it, index) => ({ ...it, leg_no: index + 1 })),
  };
}

/** What the ledger says of one operation alone. Unless the test says otherwise it has one version, entered by hand. */
export function detail(
  operation: Operation,
  more: Partial<OperationDetail> = {},
): OperationDetail {
  return {
    ...operation,
    revisions: [revision(1, operation.type, {})],
    evidence: [],
    ...more,
  };
}

/** One version of an operation, with the record of it as the ledger keeps it. */
export function revision(
  number: number,
  type: OperationType,
  payload: Record<string, unknown>,
  more: Partial<Revision> = {},
): Revision {
  return {
    revision: number,
    kind: number === 1 ? "original" : "replace",
    type,
    payload,
    reason: number === 1 ? null : "Typed in wrong",
    recorded_at: moment(`2026-11-0${number}T09:05:59.123456Z`),
    ...more,
  };
}

/** Where portled-api has the files. No browser may ever hear of it. */
export const FILES = "http://portled-api.example/api/v1/imports/";

/** What a fragment of a document says of a record, and where it stands. */
export function excerpt(
  text: string,
  place: Partial<RecordEvidence> = {},
): RecordEvidence {
  return {
    import_id: STATEMENT,
    fields: ["amount"],
    excerpt: text,
    locator: "somewhere",
    page: null,
    bbox: null,
    sheet: null,
    cell_range: null,
    row_start: null,
    row_end: null,
    file_url: `${FILES}${STATEMENT}/file`,
    ...place,
  };
}

/** The import that every excerpt is from, unless it says otherwise. */
export const STATEMENT = id(90);

/** The person has recorded a statement, and the ledger has its file. It sends the file with headers of its own. */
export function hasFile(
  api: StandInApi,
  { subject }: { subject: string },
  {
    name,
    type,
    bytes,
    size = bytes.length,
    headers = {},
  }: {
    name: string;
    type: string;
    bytes: Uint8Array;
    /** What the ledger says of its length, if that isn't what it sends. */
    size?: number;
    headers?: Record<string, string>;
  },
): void {
  const person = api.for(subject);
  const isTheirs = ({ path }: { path: Record<string, string> }) => {
    if (path.import_id !== STATEMENT) throw new Refusal(404, "not_found");
  };
  person.answers("GET /imports/{import_id}", (request) => {
    isTheirs(request);
    return {
      id: STATEMENT,
      stage: "committed",
      revision: 1,
      account_id: null,
      language: null,
      original_filename: name,
      size_bytes: size,
      duplicate_of_id: null,
      failure_reason: null,
      failure_detail: null,
      committed_at: moment("2026-11-01T09:05:59.123456Z"),
      commit_result: null,
      queued_at: moment("2026-11-01T09:00:00.000000Z"),
      file_url: `${FILES}${STATEMENT}/file`,
      progress: { chunks_saved: 1 },
    };
  });
  person.answers(
    "GET /imports/{import_id}/file",
    (request) => {
      isTheirs(request);
      return bytes;
    },
    {
      "content-type": type,
      "content-disposition": "attachment",
      "cache-control": "private, no-store",
      ...headers,
    },
  );
}

/** What an operation moves at one account, or, without one, at the transfer that holds units on their way. */
export function leg(
  role: Leg["role"],
  account_id: string | null,
  asset_id: string,
  quantity: string,
  effective_on: string,
  bucket: Leg["bucket"] = account_id === null ? "in_transit" : "available",
): Omit<Leg, "leg_no"> {
  return {
    role,
    holder:
      account_id === null
        ? { kind: "transit", operation_id: id(41) }
        : { kind: "account", account_id },
    asset_id,
    bucket,
    quantity: amount(quantity),
    effective_on: day(effective_on),
    components: [],
    lots: [],
    lot_status: null,
  };
}

/** A balance that the ledger counts from, unless another one has replaced it. */
export function opening(
  number: number,
  account_id: string,
  asset_id: string,
  quantity: string,
  observed_on: string,
  more: Partial<BalanceSnapshot> = {},
): BalanceSnapshot {
  return {
    id: id(number),
    account_id,
    asset_id,
    observed_on: day(observed_on),
    quantity: amount(quantity),
    available: null,
    blocked: null,
    restricted: null,
    in_transit: null,
    purpose: "opening",
    document_date: null,
    source: "Statement of September",
    supersedes_id: null,
    reason: null,
    active: true,
    reconciliation: null,
    evidence: [],
    ...more,
  };
}

/** The balance of a statement. Its ID is the one that `statement` names, unless the test gives another. */
export function recorded(
  observed_on: string,
  account_id: string,
  asset_id: string,
  quantity: string,
  more: Partial<BalanceSnapshot> = {},
): BalanceSnapshot {
  return opening(32, account_id, asset_id, quantity, observed_on, {
    purpose: "statement",
    source: "statement",
    ...more,
  });
}

export function totals(
  known: string,
  available: string,
  coverage: Totals["coverage"] = "complete",
): Totals {
  return {
    known_total: amount(known),
    available_known_total: amount(available),
    coverage,
  };
}

export function group(
  key: string | null,
  ...figures: Parameters<typeof totals>
): SummaryGroup {
  return { key, ...totals(...figures) };
}

export function quote(
  asset_id: string,
  quote_currency: string,
  price: string,
  date: string,
  source = "manual",
): QuoteUsed {
  return {
    asset_id,
    quote_currency,
    price: amount(price),
    date: day(date),
    source,
  };
}

/** A quote as the ledger answers with it, once it is recorded, and as it lists it. */
export function recordedQuote(
  asset_id: string,
  quote_currency: string,
  price: string,
  quoted_on: string,
  source = "Bank A",
): Quote {
  return {
    id: id(60),
    asset_id,
    quote_currency,
    price: amount(price),
    quoted_on: day(quoted_on),
    source,
    recorded_at: moment("2026-11-01T09:05:59.123456Z"),
  };
}

/**
 * A holding that is anchored at the ledger, and its value, or `null` for want of a rate. All of it is available, unless
 * the test says otherwise.
 */
export function held(
  account_id: string,
  asset_id: string,
  quantity: string,
  value: string | null,
  {
    available_value = value,
    ...parts
  }: { available_value?: string | null } & Partial<
    Record<keyof Availability, string>
  > = {},
): Holding {
  const place = AT[account_id];
  if (place === undefined) throw new Error(`${account_id} is no account`);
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
    statement: null,
    value: value === null ? null : amount(value),
    available_value: available_value === null ? null : amount(available_value),
    reason: value === null ? "missing_fx_rate" : null,
    keys: { ...place, currency: PRICED_IN[asset_id] ?? null },
  };
}

/** A holding whose history begins later than the day that is shown. */
export function notKnownYet(account_id: string, asset_id: string): Holding {
  return {
    ...held(account_id, asset_id, "0", null),
    quantity: null,
    availability: null,
    history_status: "before_first_anchor",
    reason: "unknown_quantity",
  };
}

/** Units that have left the one account and haven't come to the other. No grouping but the currency has a key for them. */
export function onItsWay(
  asset_id: string,
  quantity: string,
  value: string | null,
  { from, to, sent_on }: { from: string; to: string; sent_on: string },
): Holding {
  const sent = held(from, asset_id, quantity, value, {
    available: "0",
    in_transit: quantity,
    ...(value !== null && { available_value: "0.00" }),
  });
  return {
    ...sent,
    holder: {
      kind: "transit",
      operation_id: id(41),
      from_account_id: from,
      to_account_id: to,
      sent_on: day(sent_on),
    },
    keys: {
      ...sent.keys,
      account_kind: null,
      institution: null,
      country: null,
    },
  };
}

/** The latest statement of a holding. The last two are `null` if it is older than the starting balance. */
export function statement(
  observed_on: string,
  stated: string,
  calculated: string | null,
  difference: string | null,
): NonNullable<Holding["statement"]> {
  return {
    id: id(32),
    observed_on: day(observed_on),
    document_date: null,
    source: "statement",
    reconciliation: {
      stated: amount(stated),
      calculated: calculated === null ? null : amount(calculated),
      difference: difference === null ? null : amount(difference),
      history_status: difference === null ? "before_first_anchor" : "anchored",
    },
  };
}

/** The balance of a statement that a snapshot-mode account reports. */
export function observation(
  observed_on: string,
): NonNullable<Holding["observation"]> {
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
  portfolio: Portfolio,
): void {
  const { accounts, assets, openings, statements } = portfolio;
  const person = api.for(subject);
  // What a test changes in them is what the ledger has from then on.
  person.answers("GET /settings", () => portfolio.settings);
  person.answers("GET /institutions", () => portfolio.institutions);
  person.answers("GET /institutions/{institution_id}", ({ path }) => {
    const { institutions } = portfolio;
    const institution = institutions.find(
      (it) => it.id === path.institution_id,
    );
    if (institution === undefined) throw new Refusal(404, "not_found");
    return institution;
  });
  person.answers("GET /accounts", accounts);
  person.answers("GET /accounts/{account_id}", ({ path }) => {
    const account = accounts.find((it) => it.id === path.account_id);
    if (account === undefined) throw new Refusal(404, "not_found");
    return account;
  });
  person.answers("GET /operations", ({ query }) =>
    pageOf(
      (portfolio.operations[query.account_id ?? ""] ?? [[]]).map((page) =>
        page.filter((it) => matches(it, query)),
      ),
      query.cursor,
    ),
  );
  person.answers("GET /operations/{operation_id}", ({ path }) => {
    const isAsked = (it: { id: string }) => it.id === path.operation_id;
    const listed = Object.values(portfolio.operations).flat(2).find(isAsked);
    const found = portfolio.details.find(isAsked) ?? (listed && detail(listed));
    if (found === undefined) throw new Refusal(404, "not_found");
    return found;
  });
  person.answers("GET /balance-snapshots", ({ query }) =>
    [...openings, ...statements].filter(
      (it) =>
        it.account_id === query.account_id &&
        (query.asset_id === undefined || it.asset_id === query.asset_id) &&
        (query.purpose === undefined || it.purpose === query.purpose),
    ),
  );
  person.answers("GET /assets", ({ query }) =>
    assets.filter(
      (it) => query.class === undefined || it.class === query.class,
    ),
  );
  person.answers("GET /quotes", ({ query }) =>
    portfolio.recordedQuotes.filter(
      (it) =>
        (query.asset_id === undefined || it.asset_id === query.asset_id) &&
        (query.quote_currency === undefined ||
          it.quote_currency === query.quote_currency) &&
        it.quoted_on >= (query.from_date ?? "") &&
        it.quoted_on <= (query.to_date ?? "9999"),
    ),
  );
  // What the summary lists, without its values, and like it on whichever day.
  person.answers("GET /positions", ({ query }) => ({
    as_of: day(query.as_of ?? ""),
    positions: portfolio.holdings.map((holding) => ({
      holder: holding.holder,
      asset_id: holding.asset_id,
      quantity: holding.quantity,
      availability: holding.availability,
      history_status: holding.history_status,
      observation: holding.observation,
    })),
  }));
  person.answers("GET /currencies", CURRENCIES);
  person.answers("GET /countries", COUNTRIES);
  person.answers("GET /portfolio/summary", ({ query }) =>
    summary(portfolio, query),
  );
  person.answers("GET /lots", ({ query }) => {
    const all = portfolio.lots?.[query.asset_id ?? ""] ?? [];
    const items =
      query.account_id === undefined
        ? all
        : all.filter(
            ({ holder }) =>
              holder.kind === "account" &&
              holder.account_id === query.account_id,
          );
    return { items, next_cursor: null };
  });
}

/** Where the page with this number begins, as the ledger writes a cursor. */
export const cursorOf = (page: number) =>
  Buffer.from(JSON.stringify(["desc", `page ${page}`])).toString("base64url");

/** Whether an operation of an account's list meets the other filters. A voided one has no leg that could tell its asset. */
function matches(
  { type, status, occurred_on, movements }: Operation,
  query: Record<string, string>,
): boolean {
  const { account_id, asset_id, from_date = "", to_date = "9999" } = query;
  const isLeftOut =
    status === "voided" &&
    account_id !== undefined &&
    query.include_voided !== "true";
  return (
    !isLeftOut &&
    (query.type === undefined || type === query.type) &&
    occurred_on >= from_date &&
    occurred_on <= to_date &&
    (asset_id === undefined ||
      status === "voided" ||
      movements.some(
        (leg) =>
          leg.asset_id === asset_id &&
          (account_id === undefined ||
            (leg.holder.kind === "account" &&
              leg.holder.account_id === account_id)),
      ))
  );
}

/** The first page without a cursor, and otherwise the one that it names. */
function pageOf(pages: readonly Operation[][], cursor?: string) {
  const index =
    cursor === undefined
      ? 0
      : pages.findIndex((_, page) => page > 0 && cursorOf(page) === cursor);
  const items = pages[index];
  if (items === undefined)
    throw new Refusal(422, "validation_error", {
      fields: [{ path: "cursor", reason: "invalid_cursor" }],
    });
  return {
    items,
    next_cursor: index + 1 < pages.length ? cursorOf(index + 1) : null,
  };
}

/** What the ledger answers to the query of a summary, which the stand-in has held against the contract. */
export function summary(
  { settings, holdings, totals, groups, quotes }: Portfolio,
  query: Record<string, string>,
): PortfolioSummary {
  const by = query.group_by as GroupBy | undefined;
  return {
    as_of: day(query.as_of ?? ""),
    currency: query.currency ?? settings.display_currency,
    ...totals,
    unvalued: holdings.flatMap(({ holder, asset_id, reason }) =>
      reason === null
        ? []
        : [
            {
              account_id: holder.kind === "account" ? holder.account_id : null,
              operation_id:
                holder.kind === "transit" ? holder.operation_id : null,
              asset_id,
              reason,
            },
          ],
    ),
    quotes_used: quotes,
    ...(by && { groups: groups[by] }),
    ...(query.holdings === "true" && {
      holdings: holdings.map(({ keys, ...holding }) => ({
        ...holding,
        group_key: by ? keys[by] : null,
      })),
    }),
  };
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

export function currency(id: string, fiat_code: string, name: string): Asset {
  return { id, class: "fiat", name, fiat_code, identifiers: [] };
}
