// The tokens of one session, and the only code that renews them (docs/architecture.md, "Renewing").

import { log, logError } from "../log";

export interface Token {
  value: string;
  /** In milliseconds, as the clock counts them. */
  endsAt: number;
}

export interface Tokens {
  access: Token;
  /** `null` if there is none, if nobody said when it ends, or once it was given up. */
  refresh: Token | null;
}

/** What became of a refresh token that was, or may have been, sent to Keycloak. */
export type Renewal =
  | { outcome: "renewed"; tokens: Tokens }
  | {
      outcome:
        /** Keycloak has ended the session. */
        | "refused"
        /** Nothing was sent, so the refresh token is as good as before. */
        | "unreachable"
        /** It may have been used, and nobody knows what came of it. */
        | "lost"
        /** Keycloak said something else, which is for the operator. */
        | "rejected";
    };

/** Sends a refresh token to Keycloak. It never rejects, and gives a mistake to `report`. */
export type Renew = (
  refreshToken: string,
  report: (error: unknown) => void,
) => Promise<Renewal>;

/** There is no access token now, and the session is kept: Keycloak may be back in a minute. */
export class NoTokenNow extends Error {
  constructor() {
    super("Keycloak can't be reached, and there is no access token left");
  }
}

/** In milliseconds. A token with less time left might end on its way to the API. */
const LEAST_LEFT = 60_000;
/** In milliseconds, from the end of an attempt that made no connection. */
const REST = 5_000;

export class SessionTokens {
  readonly #renew: Renew;
  readonly #clock: () => number;
  #tokens: Tokens;
  /** The one that is under way. Everyone who needs a token waits for it. */
  #renewal: Promise<void> | null = null;
  #restsUntil = -Infinity;
  #refused = false;
  #closed = false;

  constructor(tokens: Tokens, renew: Renew, clock: () => number) {
    this.#tokens = tokens;
    this.#renew = renew;
    this.#clock = clock;
  }

  /**
   * A token to send, renewed first if it is due, or `null` if the session has none any more. `refused` is the one that
   * the API has just refused. Throws `NoTokenNow`.
   */
  async accessToken(
    requestId: string,
    refused?: string,
  ): Promise<string | null> {
    // Nothing may wait between the question and the promise that answers it, or two requests would both start one.
    if (this.#renewal === null) {
      const refresh = this.#dueRefreshToken(refused);
      if (refresh !== null)
        this.#renewal = this.#replaceTokens(refresh, requestId);
    }
    if (this.#renewal !== null) await this.#renewal;

    if (this.#closed || this.over !== null) return null;
    const { access, refresh } = this.#tokens;
    if (access.value !== refused && access.endsAt > this.#clock())
      return access.value;
    if (refresh !== null) throw new NoTokenNow();
    return null;
  }

  /** Why the session can't go on. While a renewal is under way its answer decides, and not the time. */
  get over(): "refused" | "expired" | null {
    if (this.#refused) return "refused";
    if (this.#renewal !== null) return null;
    const { access, refresh } = this.#tokens;
    return (refresh ?? access).endsAt <= this.#clock() ? "expired" : null;
  }

  /** For signing out. Nobody gets an access token from now on. Gives the refresh token that is left to revoke. */
  async giveUp(): Promise<string | undefined> {
    this.#closed = true;
    // It can't be called back, and brings a token that Keycloak has to hear of.
    await this.#renewal;
    return this.#tokens.refresh?.value;
  }

  /** The refresh token, if it has to be used now, and may be. */
  #dueRefreshToken(refused: string | undefined): string | null {
    const { access, refresh } = this.#tokens;
    const now = this.#clock();
    const isDue = access.value === refused || access.endsAt - now < LEAST_LEFT;
    const mayTry = !this.#closed && this.over === null;
    return isDue && mayTry && now >= this.#restsUntil
      ? (refresh?.value ?? null)
      : null;
  }

  async #replaceTokens(refreshToken: string, requestId: string): Promise<void> {
    const renewal = await this.#renew(refreshToken, (error) => {
      logError(error, requestId);
    });
    this.#renewal = null;
    const { outcome } = renewal;
    if (outcome === "refused") {
      // The line of the session's end says it.
      this.#refused = true;
      this.#tokens = { ...this.#tokens, refresh: null };
      return;
    }
    if (outcome === "renewed") this.#tokens = renewal.tokens;
    else if (outcome === "unreachable") this.#restsUntil = this.#clock() + REST;
    // A second use would end Keycloak's session, so it is never sent again.
    else this.#tokens = { ...this.#tokens, refresh: null };
    log({
      event: "session.renewed",
      request_id: requestId,
      why: outcome === "renewed" ? null : outcome,
    });
  }
}
