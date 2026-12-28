// What the form of a new account holds, and what it becomes. The names are the request's, so a refusal lands beside its
// field. A field of which the kind has none is left out: what isn't on the screen isn't sent.

import type { Account, NewAccount } from "../contract/api";
import { toBody, valueOf, type Values } from "./values";

const currencyName = (place: number) => `currencies.${place}`;

/** The names of the currencies on the form, up to the first place that is missing. */
export function currencyNames(values: Values): string[] {
  const names: string[] = [];
  while (Object.hasOwn(values, currencyName(names.length)))
    names.push(currencyName(names.length));
  return names;
}

/** Without the currency at this place, and those after it one place up. */
export function withoutCurrency(values: Values, place: number): Values {
  const names = currencyNames(values);
  const codes = names
    .filter((_, index) => index !== place)
    .map((name) => valueOf(values, name));
  const rest = Object.entries(values).filter(([name]) => !names.includes(name));
  return Object.fromEntries([
    ...rest,
    ...codes.map((code, index) => [currencyName(index), code] as const),
  ]);
}

/** With one more currency, which is still to be chosen. */
export function withCurrency(values: Values): Values {
  return { ...values, [currencyName(currencyNames(values).length)]: "" };
}

/** The names that the form has for what is chosen. */
export function accountNames(values: Values): string[] {
  return [
    "kind",
    "institution_id",
    "label",
    ...currencyNames(values),
    ...(valueOf(values, "kind") === "wallet" ? ["custody_country"] : []),
    "opened_on",
    "tracking_mode",
    "allow_negative",
  ];
}

export function requestedAccount(values: Values): Values {
  return Object.fromEntries(
    accountNames(values).map((name) => [name, valueOf(values, name)]),
  );
}

export function newAccountOf(values: Values): NewAccount {
  const { allow_negative: negative, ...rest } = requestedAccount(values);
  return {
    ...toBody<Omit<NewAccount, "allow_negative">>(rest, []),
    allow_negative: negative === "true",
  };
}

/** The ledger lists the currencies of an account by the alphabet, and each once. */
export const asListed = (currencies: readonly string[]) =>
  [...new Set(currencies)].sort();

/** Whether the ledger's account has all that was asked for. One that was just opened isn't closed. */
export function isAccountOf(account: Account, asked: NewAccount): boolean {
  return (
    account.closed_on === null &&
    account.label === asked.label &&
    account.kind === asked.kind &&
    account.tracking_mode === asked.tracking_mode &&
    account.institution_id === (asked.institution_id ?? null) &&
    account.custody_country === (asked.custody_country ?? null) &&
    account.opened_on === (asked.opened_on ?? null) &&
    account.allow_negative === asked.allow_negative &&
    asListed(account.currencies).join() ===
      asListed(asked.currencies ?? []).join()
  );
}
