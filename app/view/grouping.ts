// How the list of holdings stands in the address (docs/architecture.md, "The list in the address"). Each change gives the
// query of the page with that one thing changed, and all else as it is.

import { queryOf } from "./view";

export type Grouping = "country" | "institution" | "kind" | "currency";

interface List {
  by: Grouping;
  /** The keys of the groups that are closed. `null` is the group without a key. */
  closed: (string | null)[];
  /** Whether holdings of nothing are shown. */
  empties: boolean;
}

/** Country isn't written down, and neither is a group that is open. */
const WRITTEN: readonly Grouping[] = ["institution", "kind", "currency"];
/** No key is this word: a country has two letters, a currency three capitals, and an institution a long ID. */
const NO_KEY = "none";

export function readList(search: URLSearchParams): List {
  return {
    by: WRITTEN.find((by) => by === search.get("group")) ?? "country",
    closed: search
      .getAll("closed")
      .map((word) => (word === NO_KEY ? null : word)),
    empties: search.get("empty") === "shown",
  };
}

export function regrouped(search: URLSearchParams, by: Grouping): string {
  const next = new URLSearchParams(search);
  // Another grouping has other keys.
  next.delete("closed");
  if (by === "country") next.delete("group");
  else next.set("group", by);
  return queryOf(next);
}

export function folded(search: URLSearchParams, key: string | null): string {
  const next = new URLSearchParams(search);
  const word = key ?? NO_KEY;
  // It may be on its way to being closed, while the page still shows it open.
  if (!next.has("closed", word)) next.append("closed", word);
  return queryOf(next);
}

/** Without a key it opens every group. */
export function unfolded(search: URLSearchParams, key?: string | null): string {
  const next = new URLSearchParams(search);
  if (key === undefined) next.delete("closed");
  else next.delete("closed", key ?? NO_KEY);
  return queryOf(next);
}

export function withEmpties(search: URLSearchParams, shown: boolean): string {
  const next = new URLSearchParams(search);
  if (shown) next.set("empty", "shown");
  else next.delete("empty");
  return queryOf(next);
}
