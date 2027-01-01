// An account's latest operations, for linking a fee or withheld tax to the operation it belongs to. The chosen account
// changes while the person types, so the form asks here and keeps its address and its draft.

import { data, redirect } from "react-router";

import { isId } from "../.server/api/page-failure";
import { currencies } from "../.server/api/reference";
import { safeReturnTo } from "../.server/identity/return-to";
import { ifAnswered } from "../.server/screens/frame";
import { latestOperations } from "../.server/screens/operation-entry";
import { callerContext } from "../context";
import type { LatestAnswer } from "../forms/operations/charge";
import type { Route } from "./+types/operation.latest";

export async function loader({ request, url, context }: Route.LoaderArgs) {
  if (!new URL(request.url).pathname.endsWith(".data"))
    return redirect(safeReturnTo(url.searchParams.get("return_to")));
  const accountId = url.searchParams.get("account_id") ?? "";
  if (!isId(accountId)) throw data(null, { status: 400 });
  const { api } = context.get(callerContext);
  // An error that is thrown to the form would take its place.
  const latest = await ifAnswered(
    currencies(api).then((listed) =>
      latestOperations(api, accountId, listed, request.signal),
    ),
  );
  return { accountId, latest } satisfies LatestAnswer;
}

/**
 * Is never shown, because as a document the loader leads to the form. Without a component React Router would send a
 * failure of the layout's middleware there as JSON instead of the layout's error page.
 */
export default function Nothing() {
  return null;
}
