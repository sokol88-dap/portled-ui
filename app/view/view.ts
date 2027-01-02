// The chosen date and currency live in the address, as `on` and `in` (docs/architecture.md, "The chosen date and
// currency").

import { type BusinessDate, isCalendarDate } from "../dates/business-date";

/** The one-time choice that an asset registration brings back to an entry draft. */
export const USE_ASSET = "use_asset";
export const ASSET_REGISTRATION = "asset_registration";

export interface View {
  /** The current date in UTC, which is shown if none is chosen. */
  today: BusinessDate;
  /** The day that the address names. */
  on: BusinessDate | null;
  /** The code of the currency that the address names. */
  in: string | null;
  /** Whether the address names a day that no calendar has, and something that can't be a currency. */
  refused: { on: boolean; in: boolean };
}

/** Only the ledger knows which codes there are. This is their form. */
const CODE = /^[A-Z]{3}$/;

export function readView(search: URLSearchParams, today: BusinessDate): View {
  // A form without a script sends an empty field too, and that names nothing.
  const on = search.get("on") ?? "";
  const code = search.get("in") ?? "";
  return {
    today,
    on: isCalendarDate(on) ? on : null,
    in: CODE.test(code) ? code : null,
    refused: {
      on: on !== "" && !isCalendarDate(on),
      in: code !== "" && !CODE.test(code),
    },
  };
}

/**
 * The view with a currency that exists. A code of the right form that the API's list doesn't have is refused as one that
 * can't be a currency is. So the control and the figures agree.
 */
export function withKnownCurrency(
  view: View,
  listed: readonly { code: string }[],
): View {
  if (view.in === null || listed.some(({ code }) => code === view.in))
    return view;
  return { ...view, in: null, refused: { ...view.refused, in: true } };
}

/** The day at whose end everything is shown, or `null` if the address names one that no calendar has. */
export function shownDay({ on, today, refused }: View): BusinessDate | null {
  return refused.on ? null : (on ?? today);
}

/**
 * The query with the date and the currency of the page. The address that hides amounts only leads back, and a page is there
 * only if that failed. Then they are in the path that it leads back to. Take nothing else from there: it comes from outside.
 */
export function searchOf({
  pathname,
  search,
}: {
  pathname: string;
  search: string;
}): URLSearchParams {
  const query = new URLSearchParams(search);
  if (pathname !== "/preferences/amounts") return query;
  return new URLSearchParams(
    query.get("return_to")?.replace(/^[^?]*/, "") ?? "",
  );
}

/** The path to another screen with the date and the currency of this one. What the path names itself stays. */
export function viewPath(path: string, search: URLSearchParams): string {
  const [pathname = "", query = ""] = path.split("?");
  const next = new URLSearchParams(query);
  for (const name of ["on", "in"]) {
    const value = search.get(name);
    if (value !== null && !next.has(name)) next.set(name, value);
  }
  return pathname + queryOf(next);
}

/**
 * The path to a form, which leads back to this page once it is done. The date and the currency aren't in what it leads
 * back to: one that is chosen while the form is open counts there too.
 */
export function entryPath(
  path: string,
  { pathname, search }: { pathname: string; search: string },
): string {
  const [form = "", query = ""] = path.split("?");
  const next = new URLSearchParams(query);
  const back = changedView(new URLSearchParams(search), { on: null, in: null });
  next.set("return_to", pathname + back);
  return form + queryOf(next);
}

/** The query of this screen with another date or currency, and with all else as it is. `null` takes one out. */
export function changedView(
  search: URLSearchParams,
  changes: { on?: string | null; in?: string | null },
): string {
  const next = new URLSearchParams(search);
  for (const [name, value] of Object.entries(changes))
    if (value === null) next.delete(name);
    else next.set(name, value);
  return queryOf(next);
}

/** With its question mark, or nothing for none. */
export function queryOf(search: URLSearchParams): string {
  return search.size === 0 ? "" : `?${search}`;
}
