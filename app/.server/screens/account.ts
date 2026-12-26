// What the page of an account shows. Its holdings, each with its latest statement and the difference, are one answer of
// the summary, because they have to agree. The operations and the openings are others: each of them is right by itself.

import type {
  Account,
  AccountKind,
  BalanceSnapshot,
  Currency,
  DepositTerms,
  ExpectedPayment,
  Leg,
  Operation,
  Page_Operation_,
  SummaryHolding,
} from "../../contract/api";
import { accountOn, accounts, assets, institutions } from "../api/catalog";
import type { CallerApi } from "../api/client";
import { balanceSnapshots, operations } from "../api/ledger";
import { portfolioSummary } from "../api/portfolio";
import { countries } from "../api/reference";
import { ApiRefused } from "../api/results";
import { type Statement, statementOf } from "./assets";
import { namesOf, type Place, type Unit as NamedUnit } from "./names";
import { amongOperations, openingsOfPage } from "./opening-pages";

type Day = Operation["occurred_on"];
type Unit = Pick<NamedUnit, "name" | "minorUnits">;

/** Where a page of the operations begins that isn't the newest one. */
interface PageStart {
  cursor: string;
  /** The day of the last operation of the page before. */
  before: Day;
}

export interface AccountPage {
  day: Day;
  label: string;
  /** `null` for an account that no institution keeps. The name is `null` if the catalog didn't have it. */
  institution: { name: string; country: string } | "unnamed" | null;
  kind: AccountKind;
  /** As of the day. The ledger calls an account open before its first day too. */
  status: Account["status"];
  closedOn: Day | null;
  /** The first day of the account, if it comes after the day that is shown. */
  opensOn: Day | null;
  /** Those of the day, and `null` if none are in effect. Only a term deposit has any. */
  terms?: Terms | null;
  /** The balance is that of the latest statement, and the operations don't change it. */
  followsStatements: boolean;
  holdings: Holding[];
  /** One page, the newest first, and the openings that belong there. */
  entries: Entry[];
  /** `null` on the last page. */
  older: PageStart | null;
  isNewest: boolean;
}

interface Terms extends Omit<Required<DepositTerms>, "expected_payments"> {
  expected_payments: (ExpectedPayment & { minorUnits: number | null })[];
}

interface Holding {
  id: string;
  unit: Unit;
  /** `null` if the history of the holding begins later. That isn't zero. */
  quantity: SummaryHolding["quantity"];
  history: SummaryHolding["history_status"];
  /** The statement that the quantity was taken from. */
  observation: { on: Day; source: string } | null;
  statement: Statement | null;
}

type Entry =
  | {
      kind: "opening";
      id: string;
      on: Day;
      unit: Unit;
      quantity: BalanceSnapshot["quantity"];
      source: string;
    }
  | {
      kind: "operation";
      id: string;
      on: Day;
      type: Operation["type"];
      isVoided: boolean;
      /** Those at this account. A voided operation has none. */
      legs: {
        id: number;
        unit: Unit;
        quantity: Leg["quantity"];
        role: Leg["role"];
        bucket: Leg["bucket"];
        /** Its own day, if it isn't that of the operation. */
        on: Day | null;
      }[];
      /** The other accounts that take part, and which way a transfer goes. */
      others: { id: string; place: Place; side: Side }[];
      /** Where units are on their way to, `"unnamed"` if this day's holdings don't say it, and `null` if none are. */
      onTheWayTo: Place | "unnamed" | null;
    };

type Side = "from" | "to" | "with";

export async function accountPage(
  api: CallerApi,
  accountId: string,
  {
    day,
    currency,
    start,
  }: { day: Day; currency: string | null; start: PageStart | null },
  listed: readonly Currency[],
  signal: AbortSignal,
): Promise<AccountPage> {
  const [
    account,
    summary,
    { page, before },
    openings,
    accountList,
    institutionList,
    assetList,
    countryList,
  ] = await Promise.all([
    accountOn(api, accountId, day, signal),
    portfolioSummary(
      api,
      { as_of: day, holdings: true, ...(currency !== null && { currency }) },
      signal,
    ),
    operationsFrom(api, accountId, start, signal),
    balanceSnapshots(
      api,
      { account_id: accountId, purpose: "opening" },
      signal,
    ),
    accounts(api, signal),
    institutions(api, signal),
    assets(api, {}, signal),
    countries(api),
  ]);
  const names = namesOf({
    accounts: accountList,
    institutions: institutionList,
    assets: assetList,
    currencies: listed,
  });
  const unitOf = (assetId: string): Unit => {
    const { name, minorUnits } = names.unitOf(assetId);
    return { name, minorUnits };
  };
  const held = summary.holdings ?? [];
  const receivers = new Map(
    held.flatMap(({ holder }) =>
      holder.kind === "transit"
        ? [[holder.operation_id, names.placeOf(holder.to_account_id)]]
        : [],
    ),
  );

  const older = page.items.at(-1)?.occurred_on;
  const operationEntries = page.items.map((it) =>
    entryOf(it, account.id, { ...names, unitOf, receivers }),
  );
  const openingEntries = openings
    .filter(({ active }) => active)
    .map((it) => ({
      kind: "opening" as const,
      id: it.id,
      on: it.observed_on,
      unit: unitOf(it.asset_id),
      quantity: it.quantity,
      source: it.source,
    }))
    .sort(byUnit);

  return {
    day: summary.as_of,
    label: account.label,
    institution: institutionOf(account, institutionList, countryList),
    kind: account.kind,
    status: account.status,
    closedOn: account.closed_on,
    opensOn:
      account.opened_on !== null && account.opened_on > day
        ? account.opened_on
        : null,
    ...(account.kind === "term_deposit" && {
      terms: account.terms && termsOf(account.terms, names.minorUnitsOf),
    }),
    followsStatements: account.tracking_mode === "snapshot",
    holdings: held
      .filter(
        ({ holder }) =>
          holder.kind === "account" && holder.account_id === account.id,
      )
      .map((one) => ({
        id: one.asset_id,
        unit: unitOf(one.asset_id),
        quantity: one.quantity,
        history: one.history_status,
        observation: one.observation && {
          on: one.observation.observed_on,
          source: one.observation.source,
        },
        statement: statementOf(one),
      }))
      .sort(byUnit),
    entries: amongOperations(
      openingsOfPage(openingEntries, {
        operations: operationEntries,
        before,
        isLast: page.next_cursor === null,
      }),
      operationEntries,
    ),
    older:
      page.next_cursor !== null && older !== undefined
        ? { cursor: page.next_cursor, before: older }
        : null,
    isNewest: before === null,
  };
}

/**
 * The page that begins there, or the newest one if the ledger can't read its cursor. That is all it can say about an
 * address that somebody has changed, or that an older version of it has made.
 */
async function operationsFrom(
  api: CallerApi,
  account_id: string,
  start: PageStart | null,
  signal: AbortSignal,
): Promise<{ page: Page_Operation_; before: Day | null }> {
  const ask = (from: { cursor?: string }) =>
    operations(
      api,
      // The voided ones are left out unless they are asked for, with each page again.
      { account_id, include_voided: true, order: "desc", ...from },
      signal,
    );
  if (start !== null)
    try {
      return {
        page: await ask({ cursor: start.cursor }),
        before: start.before,
      };
    } catch (error) {
      if (!isUnreadableCursor(error)) throw error;
    }
  return { page: await ask({}), before: null };
}

function isUnreadableCursor(error: unknown): boolean {
  return (
    error instanceof ApiRefused &&
    error.fields.some(({ reason }) => reason === "invalid_cursor")
  );
}

function entryOf(
  { id, type, status, occurred_on, movements }: Operation,
  here: string,
  {
    placeOf,
    unitOf,
    receivers,
  }: {
    placeOf: (accountId: string) => Place;
    unitOf: (assetId: string) => Unit;
    receivers: ReadonlyMap<string, Place>;
  },
): Extract<Entry, { kind: "operation" }> {
  const sides = new Map<string, Side>();
  for (const { holder, role } of movements) {
    if (holder.kind !== "account" || holder.account_id === here) continue;
    const side = sideOf(role);
    // An account that sends units may pay the fee too. That it sends says more.
    if (side !== "with" || !sides.has(holder.account_id))
      sides.set(holder.account_id, side);
  }
  const has = (role: string) => movements.some((leg) => leg.role === role);
  return {
    kind: "operation",
    id,
    on: occurred_on,
    type,
    isVoided: status === "voided",
    legs: movements
      .filter(
        ({ holder }) => holder.kind === "account" && holder.account_id === here,
      )
      .map((leg) => ({
        id: leg.leg_no,
        unit: unitOf(leg.asset_id),
        quantity: leg.quantity,
        role: leg.role,
        bucket: leg.bucket,
        on: leg.effective_on === occurred_on ? null : leg.effective_on,
      })),
    others: [...sides].map(([account, side]) => ({
      id: account,
      place: placeOf(account),
      side,
    })),
    // It has no leg at the receiver before the units have come.
    onTheWayTo:
      has("transit_in") && !has("transfer_in")
        ? (receivers.get(id) ?? "unnamed")
        : null,
  };
}

function sideOf(role: Leg["role"]): Side {
  if (role === "transfer_out") return "from";
  if (role === "transfer_in") return "to";
  return "with";
}

function institutionOf(
  { institution_id }: Account,
  institutionList: Awaited<ReturnType<typeof institutions>>,
  countryList: Awaited<ReturnType<typeof countries>>,
): AccountPage["institution"] {
  if (institution_id === null) return null;
  const found = institutionList.find(({ id }) => id === institution_id);
  if (found === undefined) return "unnamed";
  const { name, country } = found;
  return {
    name,
    country: countryList.find(({ code }) => code === country)?.name ?? country,
  };
}

/** Field by field, and `null` for each that the contract doesn't state. */
function termsOf(
  terms: DepositTerms,
  minorUnitsOf: (currency: string) => number | null,
): Terms {
  return {
    effective_on: terms.effective_on,
    rate: terms.rate,
    rate_unit: terms.rate_unit,
    maturity_on: terms.maturity_on ?? null,
    compounding: terms.compounding ?? null,
    top_ups: terms.top_ups ?? null,
    renewal: terms.renewal ?? null,
    early_withdrawal: terms.early_withdrawal ?? null,
    notes: terms.notes ?? null,
    expected_payments: (terms.expected_payments ?? []).map(
      ({ due_on, amount, currency, kind }) => ({
        due_on,
        amount,
        currency,
        kind,
        minorUnits: minorUnitsOf(currency),
      }),
    ),
  };
}

const { compare } = new Intl.Collator("en", { numeric: true });

/** By the names that are shown, and never by an amount. What has none comes last. */
function byName(one: string | null, other: string | null): number {
  if (one === null || other === null)
    return one === other ? 0 : one === null ? 1 : -1;
  return compare(one, other);
}

function byUnit(one: { unit: Unit }, other: { unit: Unit }): number {
  return byName(one.unit.name, other.unit.name);
}

export interface ListedAccount {
  id: string;
  label: string;
  /** `undefined` for an account that no institution keeps, and `null` if the catalog didn't have its name. */
  institution?: string | null;
  kind: AccountKind;
  /** That of today. An account that closes on a later day is still open. */
  status: Account["status"];
  closedOn: Day | null;
}

/** Every account, open and closed, by its institution and its name. Those without an institution come last. */
export async function accountList(
  api: CallerApi,
  signal: AbortSignal,
): Promise<ListedAccount[]> {
  const [all, institutionList] = await Promise.all([
    accounts(api, signal),
    institutions(api, signal),
  ]);
  const { placeOf } = namesOf({
    accounts: all,
    institutions: institutionList,
    assets: [],
    currencies: [],
  });
  return all
    .map(({ id, label, kind, status, closed_on }) => {
      const { institution } = placeOf(id);
      return {
        id,
        label,
        ...(institution !== undefined && { institution }),
        kind,
        status,
        closedOn: closed_on,
      };
    })
    .sort(
      (one, other) =>
        byName(one.institution ?? null, other.institution ?? null) ||
        compare(one.label, other.label),
    );
}
