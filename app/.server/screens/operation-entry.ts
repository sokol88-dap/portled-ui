// What the form for an operation shows: what there is to choose from, what the address has filled in, and beside the form
// what an account held at the end of the day before.

import type { Currency } from "../../contract/api";
import {
  type BusinessDate,
  dayBefore,
  isCalendarDate,
} from "../../dates/business-date";
import { accounts, assets, institutions, settings } from "../api/catalog";
import type { CallerApi } from "../api/client";
import { operations } from "../api/ledger";
import { lots, positions } from "../api/portfolio";
import { choicesOf } from "./frame";
import { byName, namesOf } from "./names";

/** What the fields need, and by the names of the fields what stands in them at first. `day` is the one that is shown. */
export async function operationEntryOf(
  api: CallerApi,
  search: URLSearchParams,
  day: BusinessDate,
  listed: readonly Currency[],
  signal: AbortSignal,
) {
  const [accountList, institutionList, assetList, saved] = await Promise.all([
    accounts(api, signal),
    institutions(api, signal),
    assets(api, {}, signal),
    settings(api, signal),
  ]);
  const { placeOf } = namesOf({
    accounts: accountList,
    institutions: institutionList,
    assets: assetList,
    currencies: listed,
  });
  const { own, others } = choicesOf(saved, assetList, listed);
  const accountId = search.get("account_id");
  const asset = assetList.find(({ id }) => id === search.get("asset_id"));
  const bookedOn = search.get("booked_on") ?? "";
  return {
    entry: {
      // A closed one too, because what happened up to its closing day can still be added.
      accounts: accountList
        .map(({ id }) => ({ id, place: placeOf(id) }))
        .sort(
          (one, other) =>
            byName(
              one.place.institution ?? null,
              other.place.institution ?? null,
            ) || byName(one.place.account, other.place.account),
        ),
      assets: assetList
        .map(({ id, name, fiat_code }) => ({
          id,
          name: fiat_code ?? name,
          isCurrency: fiat_code !== null,
          minorUnits:
            listed.find(({ code }) => code === fiat_code)?.minor_units ?? null,
        }))
        .sort((one, other) => byName(one.name, other.name)),
      currencies: { own, others },
      minorUnits: Object.fromEntries(
        listed.map(({ code, minor_units }) => [code, minor_units]),
      ),
    },
    // What the address names and the person doesn't have is left empty.
    initial: {
      booked_on: isCalendarDate(bookedOn) ? bookedOn : day,
      ...(accountList.some(({ id }) => id === accountId) &&
        accountId !== null && { account_id: accountId }),
      ...(asset &&
        (asset.fiat_code
          ? { currency: asset.fiat_code }
          : { asset_id: asset.id })),
    },
  };
}

/** What the account held at the end of the day before `day`, by each thing that it held. */
export async function heldBefore(
  api: CallerApi,
  accountId: string,
  day: BusinessDate,
  listed: readonly Currency[],
  signal: AbortSignal,
) {
  const before = dayBefore(day);
  const [{ positions: found }, assetList] = await Promise.all([
    positions(api, { as_of: before, account_id: accountId }, signal),
    assets(api, {}, signal),
  ]);
  const { unitOf } = namesOf({
    accounts: [],
    institutions: [],
    assets: assetList,
    currencies: listed,
  });
  return {
    before,
    held: found
      .flatMap(({ holder, asset_id, quantity, history_status, observation }) =>
        holder.kind === "account"
          ? [
              {
                assetId: asset_id,
                unit: unitOf(asset_id),
                quantity,
                history: history_status,
                observedOn: observation?.observed_on ?? null,
              },
            ]
          : [],
      )
      .sort((one, other) => byName(one.unit.name, other.unit.name)),
  };
}

/** The account's latest active operations, for linking a fee or withheld tax to the one it belongs to. */
export async function latestOperations(
  api: CallerApi,
  accountId: string,
  listed: readonly Currency[],
  signal: AbortSignal,
) {
  const [{ items }, assetList] = await Promise.all([
    operations(
      api,
      { account_id: accountId, order: "desc", limit: 20 },
      signal,
    ),
    assets(api, {}, signal),
  ]);
  const { unitOf } = namesOf({
    accounts: [],
    institutions: [],
    assets: assetList,
    currencies: listed,
  });
  return items
    .filter(({ status }) => status !== "voided")
    .map(({ id, type, occurred_on, movements }) => {
      const leg = movements.find(
        ({ holder }) =>
          holder.kind === "account" && holder.account_id === accountId,
      );
      const unit = leg ? unitOf(leg.asset_id) : null;
      return {
        id,
        type,
        on: occurred_on,
        unit: unit?.name ?? null,
        minorUnits: unit?.minorUnits ?? null,
        quantity: leg?.quantity ?? null,
      };
    });
}

/** Lots of an asset held at one account on a day, for choosing lots on a sale or transfer. */
export async function availableLots(
  api: CallerApi,
  {
    accountId,
    assetId,
    asOf,
  }: { accountId: string; assetId: string; asOf: BusinessDate },
  listed: readonly Currency[],
  signal: AbortSignal,
) {
  const [page, assetList] = await Promise.all([
    lots(
      api,
      {
        as_of: asOf,
        asset_id: assetId,
        account_id: accountId,
        limit: 200,
      },
      signal,
    ),
    assets(api, {}, signal),
  ]);
  const names = namesOf({
    accounts: [],
    institutions: [],
    assets: assetList,
    currencies: listed,
  });
  const unit = names.unitOf(assetId);
  const items = page.items.flatMap(({ lot, quantity, attributable_cost }) => {
    if (lot === null) return [];
    const costCurrency = lot.cost_currency;
    return [
      {
        id: lot.id,
        acquiredOn: lot.acquired_on,
        quantity,
        costStatus: lot.cost_status,
        attributableCost: attributable_cost,
        costCurrency,
        costMinorUnits:
          costCurrency === null ? null : names.minorUnitsOf(costCurrency),
      },
    ];
  });
  return {
    items,
    unit: unit.name,
    minorUnits: unit.minorUnits,
    hasMore: page.next_cursor !== null,
  };
}
