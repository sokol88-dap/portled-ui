// The sign-ins that are under way, in memory (docs/architecture.md, "Signing in").

import { randomValue, SIGN_IN_LASTS } from "./cookies";

interface SignIn {
  /** The value of the cookie that ties it to a browser. */
  browser: string;
  nonce: string;
  codeVerifier: string;
  returnTo: string;
}

/** Whether a sign-in was begun by a person, or by us after a restart. That one doesn't start over a second time. */
type Mark = "first" | "again";

class SignIns {
  readonly #clock: () => number;
  /** Tells a state of this server from one that a restart has forgotten. */
  readonly #run = randomValue();
  readonly #underWay = new Map<string, SignIn & { endsAt: number }>();

  constructor(clock: () => number) {
    this.#clock = clock;
  }

  /** `<run>.<first|again>.<random>` */
  newState(mark: Mark): string {
    return `${this.#run}.${mark}.${randomValue()}`;
  }

  keep(state: string, signIn: SignIn): void {
    const now = this.#clock();
    for (const [other, { endsAt }] of this.#underWay)
      if (endsAt <= now) this.#underWay.delete(other);
    this.#underWay.set(state, {
      ...signIn,
      endsAt: now + SIGN_IN_LASTS * 1000,
    });
  }

  /** Takes the sign-in out, so that it works once. `null` if this browser has none under this state. */
  take(state: string, browser: string | null): SignIn | null {
    const signIn = this.#underWay.get(state);
    // It stays for the browser that began it.
    if (signIn?.browser !== browser) return null;
    this.#underWay.delete(state);
    return signIn.endsAt > this.#clock() ? signIn : null;
  }

  /** Whether a restart lies between its beginning and now, for the first time. */
  isForgotten(state: string): boolean {
    const [, run, mark] =
      /^([\w-]{43})\.(first|again)\.[\w-]{43}$/.exec(state) ?? [];
    return run !== undefined && run !== this.#run && mark === "first";
  }
}

export const signIns = new SignIns(() => Date.now());
