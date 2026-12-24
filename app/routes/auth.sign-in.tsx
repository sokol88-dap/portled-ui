import { data, redirect } from "react-router";

import { safeReturnTo, signInPath } from "../.server/identity/return-to";
import { startSignIn } from "../.server/identity/sign-in";
import {
  SignInProblem,
  signInProblemTitle,
} from "../components/sign-in-problem";
import { requestIdContext } from "../context";
import type { Route } from "./+types/auth.sign-in";

export async function loader({ url, context }: Route.LoaderArgs) {
  const returnTo = safeReturnTo(url.searchParams.get("return_to"));
  const signIn = await startSignIn(returnTo, context.get(requestIdContext));
  if (signIn.outcome === "sent")
    return redirect(signIn.address, {
      headers: { "Set-Cookie": signIn.cookie },
    });
  return data({ again: signInPath(returnTo) }, { status: 503 });
}

export const meta: Route.MetaFunction = () => [
  { title: signInProblemTitle("unavailable") },
];

export default function SignIn({ loaderData }: Route.ComponentProps) {
  return <SignInProblem problem="unavailable" again={loaderData.again} />;
}
