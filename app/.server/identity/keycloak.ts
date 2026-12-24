// Every call to Keycloak, and the only code that knows openid-client (docs/architecture.md, "Two addresses of
// Keycloak").

import * as client from "openid-client";

import { config } from "../config";
import type { Tokens } from "./sessions";

const CLIENT_ID = "portled-ui";
/** In seconds. The first is for the two questions that a person waits for before the browser is sent to Keycloak. */
const BEFORE_THE_BROWSER_GOES = 2;
const OTHERWISE = 5;

/** Keycloak didn't answer: no connection, a lost one, or none in time. */
export class NoAnswer extends Error {
  constructor() {
    super("Keycloak didn't answer");
  }
}

/** Keycloak said no to this sign-in, and works as it should. */
export class SignInRefused extends Error {
  constructor() {
    super("Keycloak refused the sign-in");
  }
}

/** What ties an answer of Keycloak to the question. */
interface Checks {
  state: string;
  nonce: string;
  codeVerifier: string;
}

type Oidc = typeof config.oidc & {
  /** Where portled-ui is for a browser, as Keycloak has it registered. */
  publicUrl: string;
};

class Keycloak {
  readonly #issuer: URL;
  readonly #backchannel: URL;
  readonly #secret: string;
  readonly #publicUrl: string;
  readonly #clock: () => number;
  /** As it was read last. It says nothing about whether Keycloak is there now. */
  #known: client.Configuration | undefined;

  constructor(
    { issuer, backchannelUrl, clientSecret, publicUrl }: Oidc,
    clock: () => number,
  ) {
    this.#issuer = new URL(issuer);
    this.#backchannel = new URL(backchannelUrl);
    this.#secret = clientSecret;
    this.#publicUrl = publicUrl;
    this.#clock = clock;
  }

  /** Where the browser signs in. Asks each time whether Keycloak is there, so it throws if it isn't. */
  async authorizationUrl({
    state,
    nonce,
    codeVerifier,
  }: Checks): Promise<string> {
    const known = await this.#discover();
    return client.buildAuthorizationUrl(known, {
      redirect_uri: `${this.#publicUrl}/auth/callback`,
      scope: "openid profile",
      state,
      nonce,
      code_challenge: await client.calculatePKCECodeChallenge(codeVerifier),
      code_challenge_method: "S256",
    }).href;
  }

  /** What the code in the callback's query is worth. */
  async exchange(
    search: string,
    { state, nonce, codeVerifier }: Checks,
  ): Promise<Tokens> {
    if (this.#known === undefined)
      throw new Error("No sign-in begins without a configuration");
    // The public address, and never the `Host` that this server saw: Keycloak compares it with the one it was given.
    const callback = new URL(`/auth/callback${search}`, this.#publicUrl);
    const answer = await client
      .authorizationCodeGrant(this.#known, callback, {
        expectedState: state,
        expectedNonce: nonce,
        pkceCodeVerifier: codeVerifier,
        idTokenExpected: true,
      })
      .catch(rethrow);
    // A session without an end, or one that ends at once, would send the browser round for ever.
    if (!answer.expires_in)
      throw new Error("Keycloak doesn't say when the access token ends");
    const name = answer.claims()?.name;
    return {
      access: answer.access_token,
      refresh: answer.refresh_token,
      endsAt: this.#clock() + answer.expires_in * 1000,
      name: typeof name === "string" && name !== "" ? name : null,
    };
  }

  /**
   * Revokes the refresh token, and gives the address at which the browser ends Keycloak's own session. `null` if there
   * was no answer within two seconds, because then the browser would meet nothing there either. An answer that can't be
   * used goes to `report`. Any answer to the revocation is one, a refusal too.
   */
  async signOutUrl(
    refreshToken: string | undefined,
    report: (error: unknown) => void,
  ): Promise<string | null> {
    // Without a token to revoke the discovery document tells whether Keycloak is there.
    const question =
      refreshToken === undefined || this.#known === undefined
        ? this.#discover()
        : client.tokenRevocation(this.#known, refreshToken).catch(rethrow);
    const answered = question.then(
      () => true,
      (error: unknown) => {
        if (error instanceof NoAnswer) return false;
        report(error);
        return true;
      },
    );
    const { promise: tooLate, resolve } = Promise.withResolvers<false>();
    const timer = setTimeout(resolve, BEFORE_THE_BROWSER_GOES * 1000, false);
    // A question that is still open then ends by itself.
    const isThere = await Promise.race([answered, tooLate]);
    clearTimeout(timer);
    if (!isThere || this.#known === undefined) return null;
    // Never an id_token_hint: it would hand the ID token to the browser.
    return client.buildEndSessionUrl(this.#known, {
      post_logout_redirect_uri: `${this.#publicUrl}/signed-out`,
    }).href;
  }

  async #discover(): Promise<client.Configuration> {
    // The public issuer. With the back channel's address, or one with /.well-known/ in it, the issuer that the document
    // names wouldn't be compared.
    const known = await client
      .discovery(this.#issuer, CLIENT_ID, this.#secret, undefined, {
        // Nothing here has TLS, so the signature is all that proves an ID token.
        execute: [
          client.allowInsecureRequests,
          client.enableNonRepudiationChecks,
        ],
        timeout: BEFORE_THE_BROWSER_GOES,
        [client.customFetch]: (address, options) =>
          this.#fetch(address, options),
      })
      .catch(rethrow);
    known.timeout = OTHERWISE;
    this.#known = known;
    return known;
  }

  /** The document names the revocation endpoint at the public address, which this server can't reach. */
  async #fetch(
    address: string,
    options: client.CustomFetchOptions,
  ): Promise<Response> {
    const url = behind(address, this.#issuer, this.#backchannel);
    try {
      return await fetch(url, options as RequestInit);
    } catch {
      throw new NoAnswer();
    }
  }
}

export const keycloak = new Keycloak(
  { ...config.oidc, publicUrl: config.publicUrl.origin },
  () => Date.now(),
);

/** Where this server finds an address of the issuer. Every other address stays as it is. */
export function behind(address: string, issuer: URL, backchannel: URL): URL {
  const url = new URL(address);
  if (url.origin === issuer.origin) {
    url.protocol = backchannel.protocol;
    url.hostname = backchannel.hostname;
    // On its own, because the setter of `host` leaves the old port if the new host names none.
    url.port = backchannel.port;
  }
  return url;
}

/** Tells the two things apart that aren't a mistake: no answer, and a refusal of this sign-in. */
function rethrow(error: unknown): never {
  if (error instanceof Error && error.cause instanceof NoAnswer)
    throw error.cause;
  if (
    error instanceof client.AuthorizationResponseError ||
    (error instanceof client.ResponseBodyError &&
      error.error === "invalid_grant")
  )
    throw new SignInRefused();
  throw error;
}
