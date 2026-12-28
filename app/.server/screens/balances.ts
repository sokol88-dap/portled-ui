// What the forms of a balance need of the ledger: what stands on them, what it holds of a version that may have been
// saved, and what a refusal says more.

import { asTyped, type Decimal, same } from "../../amounts/amount";
import type {
  Account,
  Asset,
  BalanceSnapshot,
  Currency,
  SnapshotRequest,
} from "../../contract/api";
import type { BusinessDate } from "../../dates/business-date";
import { account, accounts, assets, institutions } from "../api/catalog";
import type { CallerApi } from "../api/client";
import { balanceSnapshots, operationWith } from "../api/ledger";
import { notFound } from "../api/page-failure";
import { portfolioSummary } from "../api/portfolio";
import { currencies } from "../api/reference";
import type { ApiRefused } from "../api/results";
import { currencyChoices, ifAnswered } from "./frame";
import { byName, namesOf, type Names } from "./names";

/** What a row of the page for new balances is about. A currency is named by its code, also once it has an asset. */
export type Target = { currency: string } | { assetId: string };

/** The names of the catalog, for an account and its units. */
async function namesFor(
  api: CallerApi,
  listed: readonly Currency[],
  signal: AbortSignal,
) {
  const [accountList, institutionList, assetList] = await Promise.all([
    accounts(api, signal),
    institutions(api, signal),
    assets(api, {}, signal),
  ]);
  return {
    ...namesOf({
      accounts: accountList,
      institutions: institutionList,
      assets: assetList,
      currencies: listed,
    }),
    assetList,
  };
}

/** Whether the ledger works out its balance, or takes each statement as it is. */
const followsStatements = ({ tracking_mode }: Account) =>
  tracking_mode === "snapshot";

/** The form for new balances of an account: a row for each thing that it holds on the day, or lists. */
export async function newBalances(
  api: CallerApi,
  accountId: string,
  day: BusinessDate,
  listed: readonly Currency[],
  signal: AbortSignal,
) {
  const [one, summary, names, choices] = await Promise.all([
    account(api, accountId, signal),
    portfolioSummary(api, { as_of: day, holdings: true }, signal),
    namesFor(api, listed, signal),
    currencyChoices(api, signal),
  ]);
  const held = (summary.holdings ?? []).flatMap(({ holder, asset_id }) =>
    holder.kind === "account" && holder.account_id === accountId
      ? [asset_id]
      : [],
  );
  const codeOf = new Map(
    names.assetList.map(({ id, fiat_code }) => [id, fiat_code]),
  );
  const targets = new Map(
    [
      ...one.currencies.map((currency): Target => ({ currency })),
      ...held.map((assetId): Target => {
        const currency = codeOf.get(assetId);
        return currency ? { currency } : { assetId };
      }),
    ].map((target) => [
      "currency" in target ? target.currency : target.assetId,
      target,
    ]),
  );
  return {
    place: names.placeOf(accountId),
    followsStatements: followsStatements(one),
    targets: [...targets.values()],
    assets: names.assetList
      .filter(({ fiat_code }) => fiat_code === null)
      .map(({ id, name }) => ({ id, name }))
      .sort((left, right) => byName(left.name, right.name)),
    choices: { own: choices.own, others: choices.others },
    minorUnits: Object.fromEntries(
      listed.map(({ code, minor_units }) => [code, minor_units]),
    ),
  };
}

/** Whether a new balance can be recorded: the account, and the asset or the currency, are what the person can have. */
export async function canRecordBalance(
  api: CallerApi,
  { account_id, asset_id, currency }: SnapshotRequest,
  signal: AbortSignal,
): Promise<boolean> {
  const [, assetList, listed] = await Promise.all([
    // An account that the person doesn't have is refused as not found, which is a page.
    account(api, account_id, signal),
    assets(api, {}, signal),
    currencies(api),
  ]);
  if (asset_id && currency) return false;
  return asset_id
    ? assetList.some((it) => it.id === asset_id && it.fiat_code === null)
    : listed.some(({ code }) => code === currency);
}

/** The one that stands for it now: itself, or what has replaced it in the end. */
function newestOf(
  all: readonly BalanceSnapshot[],
  one: BalanceSnapshot,
): BalanceSnapshot {
  const next = all.find(({ supersedes_id }) => supersedes_id === one.id);
  return next === undefined ? one : newestOf(all, next);
}

/** It, and each one that it has replaced, the newest first. */
function versionsOf(
  all: readonly BalanceSnapshot[],
  one: BalanceSnapshot,
): BalanceSnapshot[] {
  const before = all.find(({ id }) => id === one.supersedes_id);
  return [one, ...(before === undefined ? [] : versionsOf(all, before))];
}

/** The parts of a balance that a source may state. The ledger keeps each as it was stated, or `null`. */
const PARTS = ["available", "blocked", "restricted", "in_transit"] as const;

/** A balance as a list shows it. */
function shownOf(balance: BalanceSnapshot) {
  const { id, quantity, observed_on, purpose, source, reason } = balance;
  const { available, blocked, restricted, in_transit, document_date } = balance;
  return {
    id,
    quantity,
    available,
    blocked,
    restricted,
    in_transit,
    on: observed_on,
    purpose,
    source,
    document_date,
    reason,
  };
}

/** The form that corrects a balance, and the versions that it has had. */
export async function correctionOf(
  api: CallerApi,
  { accountId, balanceId }: { accountId: string; balanceId: string },
  listed: readonly Currency[],
  signal: AbortSignal,
) {
  const [one, all, names] = await Promise.all([
    account(api, accountId, signal),
    balanceSnapshots(api, { account_id: accountId }, signal),
    namesFor(api, listed, signal),
  ]);
  const found = all.find(({ id }) => id === balanceId);
  if (found === undefined) throw notFound();
  const { name, minorUnits } = names.unitOf(found.asset_id);
  const typed = (amount: Decimal | null) =>
    amount === null ? "" : asTyped(amount, minorUnits ?? undefined);
  const newest = newestOf(all, found);
  return {
    place: names.placeOf(accountId),
    followsStatements: followsStatements(one),
    unit: { name, minorUnits },
    /** By the names of the fields. */
    stored: {
      observed_on: found.observed_on,
      quantity: typed(found.quantity),
      available: typed(found.available),
      blocked: typed(found.blocked),
      restricted: typed(found.restricted),
      in_transit: typed(found.in_transit),
      purpose: found.purpose,
      document_date: found.document_date ?? "",
      source: found.source,
      reason: "",
    },
    /** The one that has replaced it, if one has. */
    newer: newest === found ? null : newest.id,
    versions: versionsOf(all, found).map(shownOf),
  };
}

/** The asset of a balance of this account, or `null` if the account has no such balance. */
export async function assetOfBalance(
  api: CallerApi,
  { accountId, balanceId }: { accountId: string; balanceId: string },
  signal: AbortSignal,
): Promise<string | null> {
  const all = await balanceSnapshots(api, { account_id: accountId }, signal);
  return all.find(({ id }) => id === balanceId)?.asset_id ?? null;
}

/** A version that may have been saved, as the request that was made of it. */
export interface AskedBalance {
  version: string;
  request: SnapshotRequest;
}

/** Whether both state the same amount, as "20" and "20.00" do, or both state none. None isn't zero. */
function statesTheSame(found: Decimal | null, sent: Decimal | null = null) {
  return found === null || sent === null ? found === sent : same(found, sent);
}

/**
 * Whether a balance is the one that was sent: the same account, asset, day and purpose, the same quantity and parts, it
 * still counts, and it has replaced just what the request replaces, which for a new balance is nothing. A correction is a
 * whole new record, and another one of the same balance may have the same totals, so there the rest is compared too.
 */
function isBalanceOf(
  found: BalanceSnapshot,
  request: SnapshotRequest,
  assetId: string,
): boolean {
  const replaced = request.supersedes_id ?? null;
  return (
    found.active &&
    found.account_id === request.account_id &&
    found.asset_id === assetId &&
    found.observed_on === request.observed_on &&
    found.purpose === request.purpose &&
    // A version comes from the browser's storage, so it may lack what a request has.
    statesTheSame(found.quantity, request.quantity) &&
    PARTS.every((part) => statesTheSame(found[part], request[part])) &&
    found.supersedes_id === replaced &&
    (replaced === null ||
      (found.source === request.source &&
        found.reason === (request.reason ?? null) &&
        found.document_date === (request.document_date ?? null)))
  );
}

export interface BalancesThere {
  version: string;
  isThere: boolean;
  /** What counts now where the version would stand. */
  has: ReturnType<typeof shownOf>[];
}

/** What the ledger holds of each of these versions of one account, each by its own values. It only reads. */
export async function balancesThere(
  api: CallerApi,
  accountId: string,
  asked: readonly AskedBalance[],
  signal: AbortSignal,
): Promise<BalancesThere[]> {
  // The assets are asked for now: the first balance in a currency has made its asset.
  const [all, assetList] = await Promise.all([
    balanceSnapshots(api, { account_id: accountId }, signal),
    assets(api, {}, signal),
  ]);
  return asked.map(({ version, request }) => {
    const replaced = all.find(({ id }) => id === request.supersedes_id);
    const assetId =
      request.asset_id ??
      replaced?.asset_id ??
      assetList.find(
        ({ fiat_code }) => fiat_code && fiat_code === request.currency,
      )?.id;
    // Without an asset for the currency nothing was ever recorded in it.
    if (assetId === undefined) return { version, isThere: false, has: [] };
    const has =
      replaced === undefined
        ? all.filter(
            (it) =>
              it.active &&
              it.asset_id === assetId &&
              it.observed_on === request.observed_on,
          )
        : [newestOf(all, replaced)];
    return {
      version,
      isThere: all.some((it) => isBalanceOf(it, request, assetId)),
      has: has.map(shownOf),
    };
  });
}

/** The words for an account and a unit, or none if the ledger can't be asked for them now. */
async function unitAndPlace(
  api: CallerApi,
  { accountId, assetId }: { accountId: string; assetId: string },
  listed: readonly Currency[],
  signal: AbortSignal,
) {
  const names: Pick<Names, "placeOf" | "unitOf"> | null = await ifAnswered(
    namesFor(api, listed, signal),
  );
  const unit = names?.unitOf(assetId);
  return {
    place: names?.placeOf(accountId) ?? { account: null },
    unit: {
      name: unit?.name ?? null,
      minorUnits: unit?.minorUnits ?? null,
    },
  };
}

/** The starting point of the asset that the request names, if the ledger says which. */
async function openingOf(
  api: CallerApi,
  { account_id, asset_id, currency }: SnapshotRequest,
  listed: readonly Currency[],
  signal: AbortSignal,
) {
  const found = await ifAnswered(
    Promise.all([
      balanceSnapshots(api, { account_id, purpose: "opening" }, signal),
      assets(api, {}, signal),
    ]),
  );
  if (found === null) return undefined;
  const [openings, assetList] = found;
  const named = (it: Asset) =>
    asset_id ? it.id === asset_id : it.fiat_code === currency;
  const assetId = assetList.find(named)?.id;
  const opening = openings.find((it) => it.active && it.asset_id === assetId);
  if (opening === undefined) return undefined;
  const { unit } = await unitAndPlace(
    api,
    { accountId: account_id, assetId: opening.asset_id },
    listed,
    signal,
  );
  return {
    accountId: account_id,
    balanceId: opening.id,
    quantity: opening.quantity,
    unit,
    on: opening.observed_on,
  };
}

/** The balance that has replaced the one that the request replaces. */
async function newerOf(
  api: CallerApi,
  { account_id, supersedes_id }: SnapshotRequest,
  signal: AbortSignal,
) {
  const all = await ifAnswered(balanceSnapshots(api, { account_id }, signal));
  const replaced = all?.find(({ id }) => id === supersedes_id);
  if (all === null || replaced === undefined) return undefined;
  return { accountId: account_id, balanceId: newestOf(all, replaced).id };
}

/** What a reason says beside its words, in what the screen shows of it. */
export async function balanceRefusal(
  api: CallerApi,
  { reason, fields, details }: ApiRefused,
  request: SnapshotRequest,
  signal: AbortSignal,
) {
  const listed = (await ifAnswered(currencies(api))) ?? [];
  const { shortfall, operation_ids } = details;
  const [short, operations, opening, newer] = await Promise.all([
    shortfall &&
      unitAndPlace(
        api,
        {
          accountId: shortfall.holder.account_id,
          assetId: shortfall.asset_id,
        },
        listed,
        signal,
      ).then((named) => ({
        ...named,
        quantity: shortfall.quantity,
        on: shortfall.on,
        bucket: shortfall.bucket,
      })),
    operation_ids &&
      ifAnswered(
        Promise.all(operation_ids.map((id) => operationWith(api, id, signal))),
      ),
    reason === "opening_exists"
      ? openingOf(api, request, listed, signal)
      : undefined,
    fields.some((it) => it.reason === "already_superseded")
      ? newerOf(api, request, signal)
      : undefined,
  ]);
  if (!short && !operations && !opening && !newer) return undefined;
  return {
    ...(short && { shortfall: short }),
    ...(operations && {
      operations: operations.map(({ id, type, occurred_on }) => ({
        id,
        type,
        on: occurred_on,
      })),
    }),
    ...(opening && { opening }),
    ...(newer && { newer }),
  };
}
