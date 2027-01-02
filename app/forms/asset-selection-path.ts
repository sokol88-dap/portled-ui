import { matchRoutes } from "react-router";

import { queryOf, USE_ASSET } from "../view/view";
import { isKey } from "./key";

/** The back address has already been checked. Only an entry with an asset control can receive a selection. */
export function assetSelectionPath(
  back: string,
  assetId: string,
  registration: string | null,
): string | undefined {
  if (
    !isKey(registration) ||
    matchRoutes(
      [
        { path: "/accounts/:accountId/balances/new" },
        { path: "/operations/new/:type" },
      ],
      back,
    ) === null
  )
    return undefined;
  const [path = "", query = ""] = back.split("?");
  const next = new URLSearchParams(query);
  next.set(USE_ASSET, `${assetId}:${registration}`);
  return path + queryOf(next);
}
