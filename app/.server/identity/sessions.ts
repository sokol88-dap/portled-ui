// The sessions, in memory (docs/architecture.md, "Sessions"). A restart ends them all.

import { randomValue, readCookie, sessionCookie } from "./cookies";

/** What Keycloak gave for a code. */
export interface Tokens {
  access: string;
  refresh: string | undefined;
  /** When the access token ends, in milliseconds as the clock counts them. */
  endsAt: number;
  /** From the profile, where it can be missing. */
  name: string | null;
}

export class Session {
  /** New for each sign-in, so nobody but the browser that gets it can know it. */
  readonly id = randomValue();
  readonly name: string | null;
  readonly refreshToken: string | undefined;
  /** The ID in portled-api. `null` until the API could be asked, or while it refuses. */
  personId: string | null = null;
  readonly #access: string;
  readonly #endsAt: number;
  readonly #clock: () => number;

  constructor({ access, refresh, endsAt, name }: Tokens, clock: () => number) {
    this.name = name;
    this.refreshToken = refresh;
    this.#access = access;
    this.#endsAt = endsAt;
    this.#clock = clock;
  }

  /** Nothing renews a token yet, so a session ends with it. */
  get isOver(): boolean {
    return this.#endsAt <= this.#clock();
  }

  /** For the API client. `refused` is the token that the API has just refused. */
  accessToken(refused?: string): Promise<string | null> {
    const ended = this.isOver || refused !== undefined;
    return Promise.resolve(ended ? null : this.#access);
  }
}

/** What routes get. The refresh token is for signing out alone, and only `Sessions.end` gives it. */
export type RouteSession = Omit<Session, "refreshToken">;

class Sessions {
  readonly #byId = new Map<string, Session>();

  add(session: Session): void {
    for (const { id, isOver } of this.#byId.values())
      if (isOver) this.#byId.delete(id);
    this.#byId.set(session.id, session);
  }

  find(id: string): RouteSession | null {
    const session = this.#byId.get(id);
    if (session === undefined) return null;
    if (!session.isOver) return session;
    this.#byId.delete(id);
    return null;
  }

  /** Removes it, whether it is over or not, and gives the refresh token that is left to revoke. */
  end(id: string): string | undefined {
    const session = this.#byId.get(id);
    this.#byId.delete(id);
    return session?.refreshToken;
  }
}

export const sessions = new Sessions();

/** The session of the browser that sent this request. */
export async function sessionOf(
  request: Request,
): Promise<RouteSession | null> {
  const id = await readCookie(sessionCookie, request);
  return id === null ? null : sessions.find(id);
}

/** For a session whose token the API doesn't accept any more. */
export function endSession({ id }: RouteSession): void {
  sessions.end(id);
}
