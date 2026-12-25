// The names of what a person has, and their settings. The lists come whole, because a catalog is small.

import type {
  Account,
  Asset,
  AssetClassInput,
  Institution,
  PortfolioSummary,
  Settings,
} from "../../contract/api";
import type { CallerApi } from "./client";

export function accounts(
  api: CallerApi,
  signal: AbortSignal,
): Promise<Account[]> {
  return api.read("GET /accounts", { query: {}, signal });
}

/** With the terms of a term deposit as they are in effect on the day. The list has those of today. */
export function accountOn(
  api: CallerApi,
  account_id: string,
  as_of: PortfolioSummary["as_of"],
  signal: AbortSignal,
): Promise<Account> {
  return api.read("GET /accounts/{account_id}", {
    path: { account_id },
    query: { as_of },
    signal,
  });
}

export function institutions(
  api: CallerApi,
  signal: AbortSignal,
): Promise<Institution[]> {
  return api.read("GET /institutions", { query: {}, signal });
}

/** All of them, or those of one class. */
export function assets(
  api: CallerApi,
  query: { class?: AssetClassInput },
  signal: AbortSignal,
): Promise<Asset[]> {
  return api.read("GET /assets", { query, signal });
}

export function settings(
  api: CallerApi,
  signal: AbortSignal,
): Promise<Settings> {
  return api.read("GET /settings", { signal });
}
