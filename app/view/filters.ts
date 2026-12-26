// Which operations the address names (docs/architecture.md, "The filters in the address").

import type { OperationTypeInput } from "../contract/api";
import { type BusinessDate, isCalendarDate } from "../dates/business-date";
import { WORDS } from "../text/codes";
import { queryOf } from "./view";

/** `null` is any. */
export interface Filters {
  account: string | null;
  asset: string | null;
  type: OperationTypeInput | null;
  from: BusinessDate | null;
  to: BusinessDate | null;
}

export type FilterName = keyof Filters;
const NAMES: readonly FilterName[] = ["account", "asset", "type", "from", "to"];

/** The filters, and those that name nothing that there is. Each of these filters nothing, and is refused. */
export function readFilters(
  search: URLSearchParams,
  known: { accounts: readonly string[]; assets: readonly string[] },
): { filters: Filters; refused: FilterName[] } {
  // A form without a script sends an empty field too, and that names nothing.
  const written = (name: FilterName) => search.get(name) ?? "";
  const oneOf = (name: FilterName, ids: readonly string[]) =>
    ids.find((id) => id === written(name)) ?? null;
  const dayAt = (name: FilterName) => {
    const day = written(name);
    return isCalendarDate(day) ? day : null;
  };
  const type = written("type");
  const filters: Filters = {
    account: oneOf("account", known.accounts),
    asset: oneOf("asset", known.assets),
    type: isType(type) ? type : null,
    from: dayAt("from"),
    to: dayAt("to"),
  };
  return {
    filters,
    refused: NAMES.filter(
      (name) => filters[name] === null && written(name) !== "",
    ),
  };
}

/** Those of the contract. A newer ledger may have more, but nobody can choose one here. */
export const TYPES = Object.keys(WORDS.OperationType).filter(isType);

function isType(value: string): value is OperationTypeInput {
  return Object.hasOwn(WORDS.OperationType, value);
}

/** The query with these filters. It keeps the date and the currency, and no page: another list has other pages. */
export function filteredBy(
  search: URLSearchParams,
  chosen: Iterable<readonly [name: string, value: FormDataEntryValue]>,
): string {
  const next = new URLSearchParams();
  for (const name of ["on", "in"]) {
    const value = search.get(name);
    if (value !== null) next.set(name, value);
  }
  for (const [name, value] of chosen)
    if (NAMES.some((it) => it === name) && typeof value === "string" && value)
      next.set(name, value);
  return queryOf(next);
}
