import { logError } from "../log";
import { readCookie, sessionCookie } from "./cookies";
import { keycloak } from "./keycloak";
import { sessions } from "./sessions";

/**
 * Ends the session here whatever follows, and then tells Keycloak (docs/architecture.md, "Ending"). The address is
 * Keycloak's, or that of our own page if Keycloak doesn't answer. The cookie clears the session's.
 */
export async function signOut(
  request: Request,
  requestId: string,
): Promise<{ address: string; cookie: string }> {
  const id = await readCookie(sessionCookie, request);
  const session =
    id === null ? undefined : sessions.end(id, "signed_out", requestId);
  const refreshToken = session?.tokens.giveUp() ?? Promise.resolve(undefined);
  const address = await keycloak.signOutUrl(refreshToken, (error) => {
    logError(error, requestId);
  });
  return {
    address: address ?? "/signed-out?keycloak=unreachable",
    cookie: await sessionCookie.serialize("", { maxAge: 0 }),
  };
}
