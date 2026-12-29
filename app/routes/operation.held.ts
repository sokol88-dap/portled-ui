// What an account held at the end of the day before an entry, for the form that adds one. Account and day change while
// the person types, so the form asks here and keeps its address and its draft.

import { data, redirect } from "react-router";

import { isId } from "../.server/api/page-failure";
import { currencies } from "../.server/api/reference";
import { safeReturnTo } from "../.server/identity/return-to";
import { ifAnswered } from "../.server/screens/frame";
import { heldBefore } from "../.server/screens/operation-entry";
import { callerContext } from "../context";
import { isCalendarDate } from "../dates/business-date";
import type { HeldAnswer } from "../forms/operations/held-before";
import type { Route } from "./+types/operation.held";

export async function loader({ request, url, context }: Route.LoaderArgs) {
  // As a document it is where a sign-in leads back to, and only the form can show the figures. `url` doesn't tell the two
  // apart.
  if (!new URL(request.url).pathname.endsWith(".data"))
    return redirect(safeReturnTo(url.searchParams.get("return_to")));
  const accountId = url.searchParams.get("account_id") ?? "";
  const day = url.searchParams.get("before") ?? "";
  if (!isId(accountId) || !isCalendarDate(day))
    throw data(null, { status: 400 });
  const { api } = context.get(callerContext);
  // An error that is thrown to the form would take its place.
  const there = await ifAnswered(
    currencies(api).then((listed) =>
      heldBefore(api, accountId, day, listed, request.signal),
    ),
  );
  return { accountId, day, there } satisfies HeldAnswer;
}

/**
 * Is never shown, because as a document the loader leads to the form. Without a component React Router would send a
 * failure of the layout's middleware there as JSON instead of the layout's error page.
 */
export default function Nothing() {
  return null;
}
