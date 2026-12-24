// The sessions, in memory (docs/architecture.md, "Sessions"). A restart ends them all.

import { log, type SessionEnd } from "../log";
import { randomValue, readCookie, sessionCookie } from "./cookies";
import type { SessionTokens } from "./renewal";

/** In milliseconds. */
const BETWEEN_SWEEPS = 60_000;

export class Session {
  /** New for each sign-in, so nobody but the browser that gets it can know it. */
  readonly id = randomValue();
  /** From the profile, where it can be missing. */
  readonly name: string | null;
  readonly tokens: SessionTokens;
  /** The ID in portled-api. `null` until the API could be asked, or while it refuses. */
  personId: string | null = null;

  constructor(name: string | null, tokens: SessionTokens) {
    this.name = name;
    this.tokens = tokens;
  }

  /** For the API client, in one request. It has the shape of its `TokenSource`. */
  tokensFor(requestId: string): {
    accessToken(refused?: string): Promise<string | null>;
  } {
    return {
      accessToken: (refused) => this.tokens.accessToken(requestId, refused),
    };
  }
}

/** What routes get. The refresh token is for signing out alone, and only `Sessions.end` leads to it. */
export type RouteSession = Omit<Session, "tokens">;

export class Sessions {
  readonly #byId = new Map<string, Session>();

  constructor() {
    // It keeps no process alive that has nothing else to do.
    setInterval(() => {
      this.#sweep();
    }, BETWEEN_SWEEPS).unref();
  }

  add(session: Session, requestId: string): void {
    this.#byId.set(session.id, session);
    log({ event: "session.started", request_id: requestId });
  }

  find(id: string, requestId: string): Session | null {
    const session = this.#byId.get(id);
    if (session === undefined) return null;
    const { over } = session.tokens;
    if (over === null) return session;
    this.#remove(session, over, requestId);
    return null;
  }

  /** Removes it, whether it is over or not, and gives it back. */
  end(id: string, why: SessionEnd, requestId: string): Session | undefined {
    const session = this.#byId.get(id);
    if (session !== undefined) this.#remove(session, why, requestId);
    return session;
  }

  #sweep(): void {
    for (const session of this.#byId.values()) {
      const { over } = session.tokens;
      if (over !== null) this.#remove(session, over);
    }
  }

  #remove(session: Session, why: SessionEnd, requestId?: string): void {
    this.#byId.delete(session.id);
    log({
      event: "session.ended",
      ...(requestId !== undefined && { request_id: requestId }),
      // One that was over already didn't end by what came after.
      why: session.tokens.over ?? why,
    });
  }
}

export const sessions = new Sessions();

/** The session of the browser that sent this request, with its token renewed if it was due. Throws `NoTokenNow`. */
export async function sessionOf(
  request: Request,
  requestId: string,
): Promise<RouteSession | null> {
  const id = await readCookie(sessionCookie, request);
  if (id === null) return null;
  const session = sessions.find(id, requestId);
  if (session === null) return null;
  await session.tokens.accessToken(requestId);
  // Keycloak may have refused, or the person has signed out meanwhile.
  return sessions.find(id, requestId);
}

/** For a session whose token the API doesn't accept any more. */
export function endSession({ id }: RouteSession, requestId: string): void {
  sessions.end(id, "not_accepted", requestId);
}
