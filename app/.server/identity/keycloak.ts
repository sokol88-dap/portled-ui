// Every call to Keycloak, and the only code that knows openid-client (docs/architecture.md, "Two addresses of
// Keycloak").

import { once } from "node:events";
import { type IncomingMessage, request, type RequestOptions } from "node:http";
import { text } from "node:stream/consumers";

import * as client from "openid-client";

import { config } from "../config";
import type { Renewal, Tokens } from "./renewal";

const CLIENT_ID = "portled-ui";
/** In seconds. The first is for the two questions that a person waits for before the browser is sent to Keycloak. */
const BEFORE_THE_BROWSER_GOES = 2;
const OTHERWISE = 5;

/** Keycloak didn't answer: no connection, a lost one, or none in time. */
export class NoAnswer extends Error {
  /** What was asked: an address of the discovery document, before it is mapped to the back channel. */
  readonly address: string;
  /** Whether there was a connection. Then the request may have been read. */
  readonly sent: boolean;

  constructor(address: string, sent: boolean) {
    super("Keycloak didn't answer");
    this.address = address;
    this.sent = sent;
  }
}

/** Keycloak said no to this sign-in, or to going on with it, and works as it should. */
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
  ): Promise<{ tokens: Tokens; name: string | null }> {
    // The public address, and never the `Host` that this server saw: Keycloak compares it with the one it was given.
    const callback = new URL(`/auth/callback${search}`, this.#publicUrl);
    const answer = await client
      .authorizationCodeGrant(this.#configuration, callback, {
        expectedState: state,
        expectedNonce: nonce,
        pkceCodeVerifier: codeVerifier,
        idTokenExpected: true,
      })
      .catch(rethrow);
    const name = answer.claims()?.name;
    return {
      tokens: this.#tokensOf(answer),
      name: typeof name === "string" && name !== "" ? name : null,
    };
  }

  /** Sends the refresh token once, and says what that means for it. An answer that can't be used goes to `report`. */
  async renew(
    refreshToken: string,
    report: (error: unknown) => void,
  ): Promise<Renewal> {
    try {
      const answer = await client
        .refreshTokenGrant(this.#configuration, refreshToken)
        .catch(rethrow);
      return { outcome: "renewed", tokens: this.#tokensOf(answer) };
    } catch (error) {
      if (error instanceof SignInRefused) return { outcome: "refused" };
      if (error instanceof NoAnswer) {
        // The keys for the ID token are asked for after the refresh token was used, so without them it is spent too.
        const { token_endpoint = "" } = this.#configuration.serverMetadata();
        const wasFirst = error.address === URL.parse(token_endpoint)?.href;
        return { outcome: wasFirst && !error.sent ? "unreachable" : "lost" };
      }
      if (isServerError(error)) return { outcome: "lost" };
      report(error);
      return { outcome: "rejected" };
    }
  }

  /**
   * Revokes the refresh token, once a renewal has brought it, and gives the address at which the browser ends Keycloak's
   * own session. `null` if there was no answer within two seconds in all, because then the browser would meet nothing
   * there either. An answer that can't be used goes to `report`. Any answer to the revocation is one, a refusal too.
   */
  async signOutUrl(
    refreshToken: Promise<string | undefined>,
    report: (error: unknown) => void,
  ): Promise<string | null> {
    const question = refreshToken.then(async (token) => {
      // Without a token to revoke the discovery document tells whether Keycloak is there.
      if (token === undefined || this.#known === undefined)
        await this.#discover();
      else await client.tokenRevocation(this.#known, token).catch(rethrow);
    });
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
    // What is still open then goes on by itself, so a late refresh token is revoked too.
    const isThere = await Promise.race([answered, tooLate]);
    clearTimeout(timer);
    if (!isThere || this.#known === undefined) return null;
    // Never an id_token_hint: it would hand the ID token to the browser.
    return client.buildEndSessionUrl(this.#known, {
      post_logout_redirect_uri: `${this.#publicUrl}/signed-out`,
    }).href;
  }

  /** Tokens come only after a sign-in, which has read it. */
  get #configuration(): client.Configuration {
    if (this.#known === undefined)
      throw new Error("No sign-in begins without a configuration");
    return this.#known;
  }

  #tokensOf({
    access_token,
    expires_in,
    refresh_token,
    refresh_expires_in,
  }: client.TokenEndpointResponse): Tokens {
    // A session without an end, or one that ends at once, would send the browser round for ever.
    if (!expires_in)
      throw new Error("Keycloak doesn't say when the access token ends");
    const now = this.#clock();
    const hasEnd =
      typeof refresh_expires_in === "number" && refresh_expires_in > 0;
    return {
      access: { value: access_token, endsAt: now + expires_in * 1000 },
      refresh:
        refresh_token !== undefined && hasEnd
          ? { value: refresh_token, endsAt: now + refresh_expires_in * 1000 }
          : null,
    };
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
          this.#send(address, options),
      })
      .catch(rethrow);
    known.timeout = OTHERWISE;
    this.#known = known;
    return known;
  }

  /**
   * One request, to where this server finds the address: the document names the revocation endpoint at the public one.
   * Not with `fetch`, which doesn't tell whether a connection was made. And each has a connection of its own: one that
   * Keycloak closes at the moment of its next use would cost a refresh token.
   */
  #send(
    address: string,
    options: client.CustomFetchOptions,
  ): Promise<Response> {
    return sendBackChannel(
      address,
      behind(address, this.#issuer, this.#backchannel),
      options,
    );
  }
}

/** In milliseconds. A loopback SYN drop stalls connect() without sending anything, so retry on a fresh socket. */
const CONNECT_ATTEMPT_MS = 500;

interface BackChannelTransport {
  connectAttemptMs?: number;
  createConnection?: RequestOptions["createConnection"];
}

export async function sendBackChannel(
  address: string,
  target: URL,
  { method, headers, body, signal }: client.CustomFetchOptions,
  {
    connectAttemptMs = CONNECT_ATTEMPT_MS,
    createConnection,
  }: BackChannelTransport = {},
): Promise<Response> {
  for (;;) {
    if (signal?.aborted) throw new NoAnswer(address, false);
    const state = { connected: false, connectStalled: false };
    let answer: IncomingMessage;
    let content: string;
    const attempt = new AbortController();
    const onSignal = () => {
      attempt.abort(signal?.reason);
    };
    signal?.addEventListener("abort", onSignal, { once: true });
    const connectTimer = setTimeout(() => {
      if (!state.connected) {
        state.connectStalled = true;
        attempt.abort();
      }
    }, connectAttemptMs);
    try {
      const outgoing = request(target, {
        method,
        headers,
        ...(createConnection ? { createConnection } : { agent: false }),
        signal: attempt.signal,
      });
      outgoing.once("socket", (socket) => {
        socket.once("connect", () => {
          state.connected = true;
          clearTimeout(connectTimer);
        });
      });
      // `once` hears an error only until the answer begins, and after that the answer has it too.
      outgoing.on("error", () => undefined);
      // openid-client sends forms and nothing else.
      outgoing.end(body instanceof URLSearchParams ? `${body}` : undefined);
      [answer] = (await once(outgoing, "response")) as [IncomingMessage];
      clearTimeout(connectTimer);
      content = await text(answer);
    } catch {
      clearTimeout(connectTimer);
      signal?.removeEventListener("abort", onSignal);
      // Nothing was sent on an unconnected socket, so a stalled connect can safely retry while the overall signal allows.
      if (state.connectStalled && !state.connected && !signal?.aborted)
        continue;
      throw new NoAnswer(address, state.connected);
    }
    signal?.removeEventListener("abort", onSignal);
    const received = new Headers();
    for (const [name, values = []] of Object.entries(answer.headersDistinct))
      for (const value of values) received.append(name, value);
    // An answer always has a status.
    const { statusCode: status = 0 } = answer;
    return new Response(content, { status, headers: received });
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

/** Whether Keycloak answered with a `5xx`, which openid-client gives as the cause of its error. */
function isServerError(error: unknown): boolean {
  return (
    error instanceof Error &&
    error.cause instanceof Response &&
    error.cause.status >= 500
  );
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
