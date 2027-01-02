// Lots of an asset held at an account on a day, for choosing lots on a sale or transfer. Account, asset and day change
// while the person types, so the form asks here and keeps its address and its draft.

import { data, redirect } from "react-router";

import { isId } from "../.server/api/page-failure";
import { currencies } from "../.server/api/reference";
import { safeReturnTo } from "../.server/identity/return-to";
import { ifAnswered } from "../.server/screens/frame";
import { availableLots } from "../.server/screens/operation-entry";
import { callerContext } from "../context";
import { isCalendarDate } from "../dates/business-date";
import type { LotsAnswer } from "../forms/LotRows";
import type { Route } from "./+types/operation.lots";

export async function loader({ request, url, context }: Route.LoaderArgs) {
  if (!new URL(request.url).pathname.endsWith(".data"))
    return redirect(safeReturnTo(url.searchParams.get("return_to")));
  const accountId = url.searchParams.get("account_id") ?? "";
  const assetId = url.searchParams.get("asset_id") ?? "";
  const asOf = url.searchParams.get("as_of") ?? "";
  if (!isId(accountId) || !isId(assetId) || !isCalendarDate(asOf))
    throw data(null, { status: 400 });
  const { api } = context.get(callerContext);
  // An error that is thrown to the form would take its place.
  const found = await ifAnswered(
    currencies(api).then((listed) =>
      availableLots(api, { accountId, assetId, asOf }, listed, request.signal),
    ),
  );
  return { accountId, assetId, asOf, lots: found } satisfies LotsAnswer;
}

/**
 * Is never shown, because as a document the loader leads to the form. Without a component React Router would send a
 * failure of the layout's middleware there as JSON instead of the layout's error page.
 */
export default function Nothing() {
  return null;
}
