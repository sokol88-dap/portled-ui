// Every operation that is recorded, as far as the filters let it through, and what there is to filter by.

import type { Calls, Currency } from "../../contract/api";
import { accounts, assets, institutions } from "../api/catalog";
import type { CallerApi } from "../api/client";
import { byName, type Names, namesOf, type Place } from "./names";
import {
  entryOf,
  olderThan,
  type OperationEntry,
  operationsFrom,
  type PageStart,
} from "./operation-rows";

type Query = Calls["GET /operations"]["query"];

interface Catalog {
  names: Names;
  /** Each in the order of the names that are shown. */
  accounts: { id: string; place: Place }[];
  assets: { id: string; name: string }[];
}

/** What a person can filter by. It comes first, because only it knows which accounts and assets there are. */
export async function catalogOf(
  api: CallerApi,
  listed: readonly Currency[],
  signal: AbortSignal,
): Promise<Catalog> {
  const [accountList, institutionList, assetList] = await Promise.all([
    accounts(api, signal),
    institutions(api, signal),
    assets(api, {}, signal),
  ]);
  const names = namesOf({
    accounts: accountList,
    institutions: institutionList,
    assets: assetList,
    currencies: listed,
  });
  return {
    names,
    accounts: accountList
      .map(({ id }) => ({ id, place: names.placeOf(id) }))
      .sort(
        ({ place: one }, { place: other }) =>
          byName(one.institution ?? null, other.institution ?? null) ||
          byName(one.account, other.account),
      ),
    assets: assetList
      .map(({ id, name, fiat_code }) => ({ id, name: fiat_code ?? name }))
      .sort((one, other) => byName(one.name, other.name)),
  };
}

export interface OperationList {
  entries: OperationEntry[];
  /** `null` on the last page. */
  older: PageStart | null;
  isNewest: boolean;
}

export async function operationList(
  api: CallerApi,
  filters: Pick<
    Query,
    "account_id" | "asset_id" | "type" | "from_date" | "to_date"
  >,
  start: PageStart | null,
  names: Names,
  signal: AbortSignal,
): Promise<OperationList> {
  const { page, before } = await operationsFrom(
    api,
    // Without it an account or an asset wouldn't find the voided ones.
    { ...filters, include_voided: true },
    start,
    signal,
  );
  return {
    entries: page.items.map((it) => entryOf(it, names, {})),
    older: olderThan(page),
    isNewest: before === null,
  };
}
