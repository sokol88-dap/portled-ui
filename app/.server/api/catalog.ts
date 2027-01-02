// The names of what a person has, and their settings. The lists come whole, because a catalog is small.

import type {
  Account,
  AccountChanges,
  Asset,
  AssetChanges,
  Calls,
  Institution,
  InstitutionChanges,
  NewAccount,
  NewAsset,
  NewInstitution,
  PortfolioSummary,
  Settings,
  SettingsChanges,
} from "../../contract/api";
import type { CallerApi } from "./client";

export function accounts(
  api: CallerApi,
  signal: AbortSignal,
): Promise<Account[]> {
  return api.read("GET /accounts", { query: {}, signal });
}

/** As it is today. */
export function account(
  api: CallerApi,
  account_id: string,
  signal: AbortSignal,
): Promise<Account> {
  return api.read("GET /accounts/{account_id}", {
    path: { account_id },
    query: {},
    signal,
  });
}

/** Sent again it makes another one: the call takes no `Idempotency-Key`. */
export function createAccount(
  api: CallerApi,
  body: NewAccount,
): Promise<Account> {
  return api.change("POST /accounts", { body });
}

/** What the body lacks stays as it is, and nothing can be cleared. A closing can't be undone. */
export function changeAccount(
  api: CallerApi,
  account_id: string,
  body: AccountChanges,
): Promise<Account> {
  return api.change("PATCH /accounts/{account_id}", {
    path: { account_id },
    body,
  });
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

export function institution(
  api: CallerApi,
  institution_id: string,
  signal: AbortSignal,
): Promise<Institution> {
  return api.read("GET /institutions/{institution_id}", {
    path: { institution_id },
    signal,
  });
}

/** Sent again it makes another one: the call takes no `Idempotency-Key`. */
export function createInstitution(
  api: CallerApi,
  body: NewInstitution,
): Promise<Institution> {
  return api.change("POST /institutions", { body });
}

/** What the body lacks stays as it is, and nothing can be cleared. */
export function changeInstitution(
  api: CallerApi,
  institution_id: string,
  body: InstitutionChanges,
): Promise<Institution> {
  return api.change("PATCH /institutions/{institution_id}", {
    path: { institution_id },
    body,
  });
}

/** The caller’s assets that match every filter sent. */
export function assets(
  api: CallerApi,
  query: Calls["GET /assets"]["query"],
  signal: AbortSignal,
): Promise<Asset[]> {
  return api.read("GET /assets", { query, signal });
}

export function asset(
  api: CallerApi,
  asset_id: string,
  signal: AbortSignal,
): Promise<Asset> {
  return api.read("GET /assets/{asset_id}", { path: { asset_id }, signal });
}

/** The API assigns the ID and canonicalizes each identifier. */
export function createAsset(api: CallerApi, body: NewAsset): Promise<Asset> {
  return api.change("POST /assets", { body });
}

/** When sent, identifiers replace the entire list. */
export function changeAsset(
  api: CallerApi,
  asset_id: string,
  body: AssetChanges,
): Promise<Asset> {
  return api.change("PATCH /assets/{asset_id}", { path: { asset_id }, body });
}

export function settings(
  api: CallerApi,
  signal: AbortSignal,
): Promise<Settings> {
  return api.read("GET /settings", { signal });
}

/** What the body lacks stays as it is, and nothing can be cleared. */
export function changeSettings(
  api: CallerApi,
  body: SettingsChanges,
): Promise<Settings> {
  return api.change("PATCH /settings", { body });
}
