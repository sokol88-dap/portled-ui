// A sign-in from its beginning to its session, for the routes (docs/architecture.md, "Signing in").

import { logError } from "../log";
import {
  randomValue,
  readCookie,
  sessionCookie,
  signInCookie,
} from "./cookies";
import { keycloak, NoAnswer, SignInRefused } from "./keycloak";
import { SessionTokens } from "./renewal";
import { type RouteSession, Session, sessions } from "./sessions";
import { signIns } from "./sign-ins";

/** The browser goes to Keycloak, with the cookie that ties the sign-in to it. */
interface Sent {
  outcome: "sent";
  address: string;
  cookie: string;
}
interface Failed {
  outcome: "refused" | "unavailable" | "not_accepted";
  /** Where the person wanted to go, for another try. */
  returnTo: string;
}

/** Asks the ledger who has signed in. The route gives it, because identity knows nothing of the API client. */
type AskWho = (
  session: RouteSession,
) => Promise<{ personId: string | null } | "not_accepted">;

export function startSignIn(
  returnTo: string,
  requestId: string,
): Promise<Sent | { outcome: "unavailable" }> {
  return begin("first", returnTo, requestId);
}

/** `search` is the query with which Keycloak sent the browser back. */
export async function finishSignIn(
  request: Request,
  search: string,
  requestId: string,
  askWho: AskWho,
): Promise<
  { outcome: "signed_in"; returnTo: string; cookie: string } | Sent | Failed
> {
  const state = new URLSearchParams(search).get("state") ?? "";
  const browser = await readCookie(signInCookie(state), request);
  const signIn = signIns.take(state, browser);
  if (signIn === null) {
    if (browser === null || !signIns.isForgotten(state))
      return { outcome: "refused", returnTo: "/" };
    // Where it was to lead is forgotten too.
    const sent = await begin("again", "/", requestId);
    return sent.outcome === "sent" ? sent : { ...sent, returnTo: "/" };
  }

  const { nonce, codeVerifier, returnTo } = signIn;
  let session: Session;
  try {
    const { tokens, name } = await keycloak.exchange(search, {
      state,
      nonce,
      codeVerifier,
    });
    session = new Session(
      name,
      new SessionTokens(
        tokens,
        (refreshToken, report) => keycloak.renew(refreshToken, report),
        () => Date.now(),
      ),
    );
  } catch (error) {
    if (error instanceof SignInRefused) return { outcome: "refused", returnTo };
    logMistake(error, requestId);
    return { outcome: "unavailable", returnTo };
  }

  const answer = await askWho(session);
  if (answer === "not_accepted") return { outcome: "not_accepted", returnTo };
  session.personId = answer.personId;
  const before = await readCookie(sessionCookie, request);
  if (before !== null) sessions.end(before, "replaced", requestId);
  sessions.add(session, requestId);
  return {
    outcome: "signed_in",
    returnTo,
    cookie: await sessionCookie.serialize(session.id),
  };
}

async function begin(
  mark: "first" | "again",
  returnTo: string,
  requestId: string,
): Promise<Sent | { outcome: "unavailable" }> {
  const state = signIns.newState(mark);
  const nonce = randomValue();
  const codeVerifier = randomValue();
  let address: string;
  try {
    address = await keycloak.authorizationUrl({ state, nonce, codeVerifier });
  } catch (error) {
    logMistake(error, requestId);
    return { outcome: "unavailable" };
  }
  const browser = randomValue();
  signIns.keep(state, { browser, nonce, codeVerifier, returnTo });
  return {
    outcome: "sent",
    address,
    cookie: await signInCookie(state).serialize(browser),
  };
}

/** An answer that can't be used is for the operator. That there was none is in the line of the request. */
function logMistake(error: unknown, requestId: string): void {
  if (!(error instanceof NoAnswer)) logError(error, requestId);
}
