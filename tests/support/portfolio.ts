// The made-up portfolio of the approved screens (docs/testing.md, "portled-api"). A test starts from it, changes what it
// is about, and has the stand-in answer with it. Nothing here is calculated: every number is written down.

import type { Decimal } from "../../app/amounts/amount";
import type {
  Account,
  Asset,
  Availability,
  Country,
  Currency,
  GroupBy,
  Institution,
  PortfolioSummary,
  QuoteUsed,
  Settings,
  SummaryGroup,
  SummaryHolding,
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
  holdings: Holding[];
  totals: Totals;
  /** What the summary has in each grouping. */
  groups: Record<GroupBy, SummaryGroup[]>;
  quotes: QuoteUsed[];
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
const COUNTRIES: Country[] = [
  { code: "CA", name: "Canada" },
  { code: "GE", name: "Georgia" },
  { code: "RU", name: "Russian Federation" },
];

export function day(written: string): BusinessDate {
  if (!isCalendarDate(written)) throw new Error(`${written} is no date`);
  return written;
}

/** As the API writes one. The brand is the API's to give, and this stands in for it. */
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
  };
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
): QuoteUsed {
  return {
    asset_id,
    quote_currency,
    price: amount(price),
    date: day(date),
    source: "manual",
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
  const { settings, institutions, accounts, assets } = portfolio;
  const person = api.for(subject);
  person.answers("GET /settings", settings);
  person.answers("GET /institutions", institutions);
  person.answers("GET /accounts", accounts);
  person.answers("GET /accounts/{account_id}", ({ path }) => {
    const account = accounts.find((it) => it.id === path.account_id);
    if (account === undefined) throw new Error("the portfolio has no such one");
    return account;
  });
  person.answers("GET /assets", ({ query }) =>
    assets.filter(
      (it) => query.class === undefined || it.class === query.class,
    ),
  );
  person.answers("GET /currencies", CURRENCIES);
  person.answers("GET /countries", COUNTRIES);
  person.answers("GET /portfolio/summary", ({ query }) =>
    summary(portfolio, query),
  );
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
