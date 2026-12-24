import { redirect } from "react-router";

import { signOut } from "../.server/identity/sign-out";
import { requestIdContext } from "../context";
import type { Route } from "./+types/auth.sign-out";

// Without a loader, so that nobody is signed out by a link or a picture.
export async function action({ request, context }: Route.ActionArgs) {
  const { address, cookie } = await signOut(
    request,
    context.get(requestIdContext),
  );
  // 303, so that the browser goes on with a GET.
  return redirect(address, { status: 303, headers: { "Set-Cookie": cookie } });
}
