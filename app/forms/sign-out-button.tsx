import type { ReactNode } from "react";

import { Button } from "../components/button";
import { useHydrated } from "../components/hydrated";
import { text } from "../text/text";
import { endDrafts } from "./drafts";

/** It can be pressed only once the browser has the page. Before that the form would leave the drafts behind. */
export function SignOutButton({
  children = text("sign_out.button"),
}: {
  children?: ReactNode;
}) {
  const hydrated = useHydrated();
  return (
    // The browser sends it, because the answer leads to Keycloak.
    <form method="post" action="/auth/sign-out" onSubmit={endDrafts}>
      <Button type="submit" disabled={!hydrated}>
        {children}
      </Button>
    </form>
  );
}
