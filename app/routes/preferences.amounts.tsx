import { data, redirect, replace } from "react-router";

import { amountsCookie } from "../.server/identity/cookies";
import { safeReturnTo } from "../.server/identity/return-to";
import type { Route } from "./+types/preferences.amounts";

/** Hides amounts, or shows them again, and leads back to the page where the button was. */
export async function action({ request, url }: Route.ActionArgs) {
  const choice = (await request.formData()).get("amounts");
  if (choice !== "hidden" && choice !== "shown")
    // Thrown, because after an answer the loader would lead back as if it had worked.
    throw data(null, { status: 400 });
  const cookie = await (choice === "hidden"
    ? amountsCookie.serialize("hidden")
    : amountsCookie.serialize("", { maxAge: 0 }));
  // The page is there already, so it gets no second entry in the history. 303, so that the browser goes on with a GET.
  return replace(returnTo(url), {
    status: 303,
    headers: { "Set-Cookie": cookie },
  });
}

/**
 * If the session is gone when the button is pressed, the sign-in ends here with a GET. It leads back and changes nothing,
 * because any site can have a link to it.
 */
export function loader({ url }: Route.LoaderArgs) {
  return redirect(returnTo(url));
}

/**
 * Is never shown, because both of the above lead back. Without a component React Router would take this for a route that
 * answers with data alone, and send a failure of the layout's middleware as JSON instead of the layout's error page.
 */
export default function Nothing() {
  return null;
}

const returnTo = (url: URL) => safeReturnTo(url.searchParams.get("return_to"));
