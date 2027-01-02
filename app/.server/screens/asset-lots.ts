// Lots of one asset at each holder on the chosen day, plus any units that no lot accounts for.

import type { Decimal } from "../../amounts/amount";
import type {
  Currency,
  Lot,
  LotHolding,
  Page_LotHolding_,
} from "../../contract/api";
import type { BusinessDate } from "../../dates/business-date";
import { accounts, asset, institutions } from "../api/catalog";
import type { CallerApi } from "../api/client";
import { lots } from "../api/portfolio";
import { ApiRefused } from "../api/results";
import { namesOf, type Place } from "./names";

export interface ShownLotRow {
  id: string;
  lot: {
    id: string;
    originOperationId: string;
    acquiredOn: BusinessDate;
    costStatus: Lot["cost_status"];
    attributableCost: Decimal | null;
    costCurrency: string | null;
    costMinorUnits: number | null;
  } | null;
  quantity: Decimal;
  reason: LotHolding["reason"];
}

interface ShownLotGroup {
  id: string;
  holder:
    | { kind: "account"; accountId: string; place: Place }
    | { kind: "transit"; operationId: string };
  rows: ShownLotRow[];
}

export interface AssetLotsPage {
  assetId: string;
  assetName: string;
  assetMinorUnits: number | null;
  day: BusinessDate;
  groups: ShownLotGroup[];
  nextCursor: string | null;
  isFirstPage: boolean;
}

export async function assetLotsPage(
  api: CallerApi,
  assetId: string,
  { day, cursor }: { day: BusinessDate; cursor: string | undefined },
  listed: readonly Currency[],
  signal: AbortSignal,
): Promise<AssetLotsPage> {
  const [foundAsset, { page, isFirstPage }, accountList, institutionList] =
    await Promise.all([
      asset(api, assetId, signal),
      lotsFrom(api, { as_of: day, asset_id: assetId }, cursor, signal),
      accounts(api, signal),
      institutions(api, signal),
    ]);
  const names = namesOf({
    accounts: accountList,
    institutions: institutionList,
    assets: [foundAsset],
    currencies: listed,
  });

  const groups: ShownLotGroup[] = [];
  for (const [index, item] of page.items.entries()) {
    const holderKey =
      item.holder.kind === "account"
        ? `account:${item.holder.account_id}`
        : `transit:${item.holder.operation_id}`;
    let group = groups.find(({ id }) => id === holderKey);
    if (group === undefined) {
      group = {
        id: holderKey,
        holder:
          item.holder.kind === "account"
            ? {
                kind: "account",
                accountId: item.holder.account_id,
                place: names.placeOf(item.holder.account_id),
              }
            : {
                kind: "transit",
                operationId: item.holder.operation_id,
              },
        rows: [],
      };
      groups.push(group);
    }
    const costCurrency = item.lot?.cost_currency ?? null;
    group.rows.push({
      id:
        item.lot !== null
          ? `${holderKey}:${item.lot.id}`
          : `${holderKey}:none:${item.reason ?? "other"}:${index}`,
      lot:
        item.lot === null
          ? null
          : {
              id: item.lot.id,
              originOperationId: item.lot.origin_operation_id,
              acquiredOn: item.lot.acquired_on,
              costStatus: item.lot.cost_status,
              attributableCost: item.attributable_cost,
              costCurrency,
              costMinorUnits:
                costCurrency === null ? null : names.minorUnitsOf(costCurrency),
            },
      quantity: item.quantity,
      reason: item.reason,
    });
  }

  return {
    assetId: foundAsset.id,
    assetName: foundAsset.fiat_code ?? foundAsset.name,
    assetMinorUnits:
      foundAsset.fiat_code === null
        ? null
        : names.minorUnitsOf(foundAsset.fiat_code),
    day,
    groups,
    nextCursor: page.next_cursor,
    isFirstPage,
  };
}

/** The page that begins at `cursor`, or the first page if the ledger can't read the cursor. */
async function lotsFrom(
  api: CallerApi,
  query: { as_of: BusinessDate; asset_id: string },
  cursor: string | undefined,
  signal: AbortSignal,
): Promise<{ page: Page_LotHolding_; isFirstPage: boolean }> {
  if (cursor !== undefined) {
    try {
      return {
        page: await lots(api, { ...query, cursor }, signal),
        isFirstPage: false,
      };
    } catch (error) {
      if (!(
        error instanceof ApiRefused &&
        error.fields.some(({ reason }) => reason === "invalid_cursor")
      )) {
        throw error;
      }
    }
  }
  return {
    page: await lots(api, query, signal),
    isFirstPage: true,
  };
}
