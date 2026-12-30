// Stands in for Keycloak over real HTTP, at two addresses as the real one with a dynamic back channel
// (docs/testing.md, "Stand-ins"). It signs real tokens, and notes whatever it is asked wrongly.

import {
  createHash,
  createHmac,
  generateKeyPairSync,
  type KeyObject,
  randomBytes,
  randomUUID,
  sign,
} from "node:crypto";
import { once } from "node:events";
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";
import { text } from "node:stream/consumers";

/** Whoever has an account in the realm. */
export interface KeycloakPerson {
  /** The `sub` of every token, by which StandInApi knows the person too. */
  subject: string;
  /** `null` if the profile has none. Then the ID token lacks the claim. */
  name: string | null;
  email: string;
}

/** What a browser shares with Keycloak, by a cookie. */
interface BrowserSession {
  id: string;
  person: KeycloakPerson;
}

/** What a code can be exchanged for, once. */
interface Granted {
  session: BrowserSession;
  nonce: string;
  challenge: string;
}

interface Answered {
  status: number;
  headers?: Record<string, string>;
  body?: string;
}

interface Asked {
  /** The address that it came to, as the client wrote it. */
  origin: string;
  /** Of the address, or of the body of a POST. */
  sent: URLSearchParams;
  session: BrowserSession | undefined;
}

type Endpoint = (asked: Asked) => Answered;

/** A renewal that is being held up. */
interface Held {
  reach: () => void;
  released: Promise<void>;
}

interface BackChannelTiming {
  phase: "discovery" | "token" | "signing_keys";
  startedAtMs: number;
  elapsedMs: number | null;
  outcome: "pending" | "finished" | "closed";
}

const CLIENT = "portled-ui";
const REALM = "/realms/portled";
const PROTOCOL = `${REALM}/protocol/openid-connect`;
const COOKIE = "STAND_IN_IDENTITY";
const KEY_ID = "key-of-the-run";
const BACK_CHANNEL_PHASES = new Map<string, BackChannelTiming["phase"]>([
  [`GET ${REALM}/.well-known/openid-configuration`, "discovery"],
  [`POST ${PROTOCOL}/token`, "token"],
  [`GET ${PROTOCOL}/certs`, "signing_keys"],
]);
/** In seconds, as in the realm. */
const LIFETIMES = { access: 300, refresh: 1800 };

// Making one takes a while, so a process has one pair for all its stand-ins.
const newKeys = () => generateKeyPairSync("rsa", { modulusLength: 2048 });
const keySetupStarted = performance.now();
const PUBLISHED = newKeys();
export const signingKeySetupMs = performance.now() - keySetupStarted;
let unpublished: KeyObject | undefined;

export class StandInKeycloak {
  /** What every token names. The browser goes there. */
  readonly issuer: string;
  readonly #publicOrigin: string;
  readonly #backOrigin: string;
  readonly #servers: readonly { server: Server; port: number }[];

  /** Where portled-ui is, once the test has said so. */
  #publicUrl: string | undefined;
  #person: KeycloakPerson | undefined;
  #secret = newSecret();
  readonly #ownSecret = this.#secret;
  #lifetimes: { access: number | null; refresh: number } = LIFETIMES;
  #changedIssuer: string | undefined;
  #changedNonce: string | undefined;
  #signsWithUnpublishedKey = false;
  #denies = false;
  #refusesCodes = false;
  #refusesRefresh = false;
  #failure: "hangs" | "unavailable" | "answers lost" | undefined;
  #held: Held | undefined;
  #leavesAfterRenewal = false;
  #backChannelTimings: BackChannelTiming[] | undefined;
  /** In milliseconds. */
  #ahead = 0;

  readonly #sessions = new Map<string, BrowserSession>();
  readonly #shared = new Set<string>();
  readonly #codes = new Map<string, Granted>();
  readonly #refreshTokens = new Map<
    string,
    { session: BrowserSession; used: boolean }
  >();
  readonly #signIns: { subject: string; askedForPassword: boolean }[] = [];
  readonly #issued: string[] = [];
  readonly #revoked: string[] = [];
  /** The subject of each refresh token that came in. */
  readonly #renewals: string[] = [];
  #broken: string[] = [];

  static async start(): Promise<StandInKeycloak> {
    const servers = [createServer(), createServer()] as const;
    for (const server of servers) {
      server.listen(0, "127.0.0.1");
      await once(server, "listening");
    }
    return new StandInKeycloak(...servers);
  }

  private constructor(front: Server, back: Server) {
    const portOf = (server: Server) => (server.address() as AddressInfo).port;
    this.#servers = [front, back].map((server) => ({
      server,
      port: portOf(server),
    }));
    this.#publicOrigin = `http://127.0.0.1:${portOf(front)}`;
    this.#backOrigin = `http://127.0.0.1:${portOf(back)}`;
    this.issuer = `${this.#publicOrigin}${REALM}`;

    // The public address serves only what a browser opens. The server has to use the other one for everything else.
    const forBrowsers: Record<string, Endpoint> = {
      [`GET ${PROTOCOL}/auth`]: (asked) => this.#authorize(asked),
      [`GET ${PROTOCOL}/logout`]: (asked) => this.#endSession(asked),
      [`POST ${PROTOCOL}/logout/logout-confirm`]: (asked) =>
        this.#confirmTheEnd(asked),
    };
    const forServers: Record<string, Endpoint> = {
      [`GET ${REALM}/.well-known/openid-configuration`]: (asked) =>
        this.#describe(asked),
      [`GET ${PROTOCOL}/certs`]: () => json(200, { keys: [publishedKey()] }),
      [`POST ${PROTOCOL}/token`]: (asked) => this.#giveTokens(asked),
      [`POST ${PROTOCOL}/revoke`]: (asked) => this.#revoke(asked),
    };
    front.on("request", (request, response) => {
      void this.#receive("public address", forBrowsers, request, response);
    });
    back.on("request", (request, response) => {
      void this.#receive("back channel", forServers, request, response);
    });
  }

  /** The variables that send portled-ui here. Its secret is right, whatever `changesSecret` does. */
  environment(): Record<string, string> {
    return {
      PORTLED_UI_OIDC__ISSUER: this.issuer,
      PORTLED_UI_OIDC__BACKCHANNEL_URL: this.#backOrigin,
      PORTLED_UI_OIDC__CLIENT_SECRET: this.#ownSecret,
    };
  }

  /** Registers the client's addresses, which are known only once portled-ui listens. Before that nobody can sign in. */
  serves(publicUrl: string): void {
    this.#publicUrl = publicUrl;
  }

  /** Whom a browser without a session signs in as from now on. No page asks. */
  signsIn(person: KeycloakPerson): void {
    this.#person = person;
  }

  /** Observes only discovery and the callback phases, and returns a snapshot when the test ends. */
  watchBackChannel(): () => readonly BackChannelTiming[] {
    const timings: BackChannelTiming[] = [];
    this.#backChannelTimings = timings;
    return () => {
      this.#backChannelTimings = undefined;
      return timings.map((timing) => ({ ...timing }));
    };
  }

  /** Each time that the person signed in, and whether Keycloak would have asked for the password. */
  signIns({ subject }: KeycloakPerson): { askedForPassword: boolean }[] {
    return this.#signIns
      .filter((it) => it.subject === subject)
      .map(({ askedForPassword }) => ({ askedForPassword }));
  }

  /** Whether a browser is still signed in to Keycloak as this person. */
  hasSession({ subject }: KeycloakPerson): boolean {
    return [...this.#sessions.values()].some(
      ({ person }) => person.subject === subject,
    );
  }

  /** Another application shares every session of this person. So a revocation doesn't end it, and Keycloak asks. */
  sharesSession({ subject }: KeycloakPerson): void {
    this.#shared.add(subject);
  }

  /** Every token that was given out: for each sign-in and each renewal the access, the ID and the refresh token. */
  issued(): readonly string[] {
    return [...this.#issued];
  }

  /** Every token that was revoked. */
  revoked(): readonly string[] {
    return [...this.#revoked];
  }

  /** How many refresh tokens of the person came in, whatever each of them got for an answer. */
  renewals({ subject }: KeycloakPerson): number {
    return this.#renewals.filter((it) => it === subject).length;
  }

  /** The next refresh token waits for `release`. `reached` resolves when it has come. */
  holdsRenewal(): { reached: Promise<void>; release(): void } {
    const reached = Promise.withResolvers<undefined>();
    const released = Promise.withResolvers<undefined>();
    this.#held = {
      reach: () => {
        reached.resolve(undefined);
      },
      released: released.promise,
    };
    return {
      reached: reached.promise,
      release: () => {
        released.resolve(undefined);
      },
    };
  }

  /** Answers the next refresh token, and from then on nothing listens at the back channel. */
  leavesAfterRenewal(): void {
    this.#leavesAfterRenewal = true;
  }

  /** Sets its clock ahead, so that its tokens are valid for a server whose clock was moved. */
  movesClock(milliseconds: number): void {
    this.#ahead += milliseconds;
  }

  /** In seconds. Without a lifetime of the access token the answer doesn't say when it ends. */
  tokensLive(lifetimes: { access?: number | null; refresh?: number }): void {
    this.#lifetimes = { ...this.#lifetimes, ...lifetimes };
  }

  /** The client has another secret from now on, so that of portled-ui is wrong. */
  changesSecret(): void {
    this.#secret = newSecret();
  }

  /** The discovery document names another issuer. */
  namesIssuer(issuer: string): void {
    this.#changedIssuer = issuer;
  }

  /** ID tokens carry this nonce, and not the one of their sign-in. */
  givesNonce(nonce: string): void {
    this.#changedNonce = nonce;
  }

  /** ID tokens are signed with a key that isn't among the published ones, under the name of one that is. */
  signsWithUnpublishedKey(): void {
    this.#signsWithUnpublishedKey = true;
  }

  /** Whoever wants to sign in is sent back with `access_denied`. */
  deniesSignIn(): void {
    this.#denies = true;
  }

  /** A code gets `invalid_grant`, as one that has run out. */
  refusesCodes(): void {
    this.#refusesCodes = true;
  }

  /** A refresh token gets `invalid_grant`, as one of a session that an administrator has ended. */
  refusesRefresh(): void {
    this.#refusesRefresh = true;
  }

  /** The token endpoint does what it is asked, and its connection closes without an answer. */
  answersLost(): void {
    this.#failure = "answers lost";
  }

  /** Every request gets `503`. */
  unavailable(): void {
    this.#failure = "unavailable";
  }

  /** Every request is taken and never answered. */
  hangs(): void {
    this.#failure = "hangs";
  }

  /** Nothing listens on either port. Open connections are closed. */
  async refuseConnections(): Promise<void> {
    for (const { server } of this.#servers) {
      if (!server.listening) continue;
      const closed = once(server, "close");
      server.close();
      server.closeAllConnections();
      await closed;
    }
  }

  /** Is there again after any of the failures above, on the same ports. */
  async recovers(): Promise<void> {
    const hung = this.#failure === "hangs";
    this.#failure = undefined;
    for (const { server, port } of this.#servers) {
      if (hung) server.closeAllConnections();
      if (server.listening) continue;
      server.listen(port, "127.0.0.1");
      await once(server, "listening");
    }
  }

  /**
   * Takes back whatever a test has changed. The sessions stay, because each test has people of its own, and so does the
   * clock, because that of the server stays ahead too.
   */
  async reset(): Promise<void> {
    await this.recovers();
    this.#person = undefined;
    this.#secret = this.#ownSecret;
    this.#lifetimes = LIFETIMES;
    this.#changedIssuer = undefined;
    this.#changedNonce = undefined;
    this.#signsWithUnpublishedKey = false;
    this.#denies = false;
    this.#refusesCodes = false;
    this.#refusesRefresh = false;
    this.#held = undefined;
    this.#leavesAfterRenewal = false;
  }

  /** Throws an error that names everything it was asked wrongly since the last check, and forgets it. */
  check(): void {
    const broken = this.#broken;
    this.#broken = [];
    if (broken.length > 0) throw new Error(broken.join("\n"));
  }

  /** Closes both servers and all connections, then does what `check` does. */
  async stop(): Promise<void> {
    await this.refuseConnections();
    this.check();
  }

  async #receive(
    where: string,
    endpoints: Record<string, Endpoint>,
    request: IncomingMessage,
    response: ServerResponse,
  ): Promise<void> {
    const { method = "", url = "", headers } = request;
    const [path = "", query = ""] = url.split("?");
    const call = `${method} ${path}`;
    if (where === "back channel") this.#noteBackChannel(call, response);
    let content: string;
    try {
      content = await text(request);
    } catch {
      // The client left in the middle of its request, so nobody hears an answer.
      return;
    }
    const renews = this.#noteRenewal(call, content);
    if (renews) {
      const held = this.#held;
      this.#held = undefined;
      held?.reach();
      await held?.released;
    }
    if (this.#failure === "hangs") return;
    if (this.#failure === "unavailable") {
      response.writeHead(503, { "content-type": "text/plain" });
      response.end("Service Unavailable");
      return;
    }
    const endpoint = endpoints[call];
    try {
      if (endpoint === undefined) throw new Error("nothing is served there");
      const {
        status,
        headers: more,
        body,
      } = endpoint({
        origin: `http://${headers.host ?? ""}`,
        sent: new URLSearchParams(method === "POST" ? content : query),
        session: this.#sessionOf(headers.cookie),
      });
      if (this.#failure === "answers lost" && path === `${PROTOCOL}/token`) {
        request.socket.destroy();
        return;
      }
      if (renews && this.#leavesAfterRenewal) {
        this.#leavesAfterRenewal = false;
        // No new connection from here on. This one gets its answer.
        for (const { server, port } of this.#servers)
          if (port === request.socket.localPort) server.close();
      }
      response.writeHead(status, more);
      response.end(body);
    } catch (error) {
      // The request comes from another process, so the test hears of it from `check`. It never names a secret or a token.
      const problem = `${call} at the ${where}: ${error instanceof Error ? error.message : String(error)}`;
      this.#broken.push(problem);
      response.writeHead(501, { "content-type": "text/plain" });
      response.end(problem);
    }
  }

  #noteBackChannel(call: string, response: ServerResponse): void {
    if (this.#backChannelTimings === undefined) return;
    const phase = BACK_CHANNEL_PHASES.get(call);
    if (phase === undefined) return;
    const started = performance.now();
    const timing: BackChannelTiming = {
      phase,
      startedAtMs: performance.timeOrigin + started,
      elapsedMs: null,
      outcome: "pending",
    };
    this.#backChannelTimings.push(timing);
    response.once("close", () => {
      timing.elapsedMs = performance.now() - started;
      timing.outcome = response.writableFinished ? "finished" : "closed";
    });
  }

  /** Whether the request brings a refresh token. It counts before anything can go wrong with it. */
  #noteRenewal(call: string, content: string): boolean {
    if (call !== `POST ${PROTOCOL}/token`) return false;
    const sent = new URLSearchParams(content);
    if (sent.get("grant_type") !== "refresh_token") return false;
    const known = this.#refreshTokens.get(sent.get("refresh_token") ?? "");
    if (known !== undefined) this.#renewals.push(known.session.person.subject);
    return true;
  }

  #sessionOf(cookies = ""): BrowserSession | undefined {
    const [, id = ""] =
      new RegExp(`(?:^|; )${COOKIE}=([^;]+)`).exec(cookies) ?? [];
    return this.#sessions.get(id);
  }

  /** The endpoints are where the real one names them: the browser's and the revocation at the public address. */
  #describe({ origin }: Asked): Answered {
    return json(200, {
      issuer: this.#changedIssuer ?? this.issuer,
      authorization_endpoint: `${this.#publicOrigin}${PROTOCOL}/auth`,
      end_session_endpoint: `${this.#publicOrigin}${PROTOCOL}/logout`,
      revocation_endpoint: `${this.#publicOrigin}${PROTOCOL}/revoke`,
      token_endpoint: `${origin}${PROTOCOL}/token`,
      jwks_uri: `${origin}${PROTOCOL}/certs`,
      response_types_supported: ["code"],
      subject_types_supported: ["public"],
      id_token_signing_alg_values_supported: ["RS256"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: [
        "client_secret_basic",
        "client_secret_post",
      ],
      authorization_response_iss_parameter_supported: true,
    });
  }

  #authorize({ sent, session }: Asked): Answered {
    expectSent(sent, "client_id", CLIENT);
    expectSent(sent, "response_type", "code");
    expectSent(sent, "scope", "openid profile");
    expectSent(sent, "redirect_uri", this.#registered("/auth/callback"));
    expectSent(sent, "code_challenge_method", "S256");
    const challenge = needed(sent, "code_challenge");
    if (!/^[\w-]{43}$/.test(challenge))
      throw new Error("the code_challenge is no SHA-256");
    const state = needed(sent, "state");
    const nonce = needed(sent, "nonce");

    const back = new URL(needed(sent, "redirect_uri"));
    back.searchParams.set("state", state);
    back.searchParams.set("iss", this.issuer);
    if (this.#denies) {
      back.searchParams.set("error", "access_denied");
      return redirect(back.href);
    }

    let current = session;
    if (current === undefined) {
      if (this.#person === undefined)
        throw new Error("the test didn't say who signs in");
      current = { id: randomUUID(), person: this.#person };
      this.#sessions.set(current.id, current);
    }
    this.#signIns.push({
      subject: current.person.subject,
      askedForPassword: session === undefined,
    });
    const code = randomBytes(32).toString("base64url");
    this.#codes.set(code, { session: current, nonce, challenge });
    back.searchParams.set("session_state", current.id);
    back.searchParams.set("code", code);
    return redirect(back.href, {
      "set-cookie": `${COOKIE}=${current.id}; Path=${REALM}/; HttpOnly; SameSite=Lax`,
    });
  }

  #giveTokens({ sent }: Asked): Answered {
    if (!this.#knowsClient(sent)) return refusal(401, "invalid_client");
    const kind = needed(sent, "grant_type");
    if (kind === "refresh_token") return this.#refresh(sent);
    if (kind !== "authorization_code")
      throw new Error("the client has no such grant");

    expectSent(sent, "redirect_uri", this.#registered("/auth/callback"));
    const code = needed(sent, "code");
    const granted = this.#codes.get(code);
    this.#codes.delete(code);
    if (this.#refusesCodes || granted === undefined)
      return refusal(400, "invalid_grant");
    const verifier = needed(sent, "code_verifier");
    if (
      createHash("sha256").update(verifier).digest("base64url") !==
      granted.challenge
    )
      throw new Error("the code_verifier isn't that of the sign-in");
    return this.#tokensFor(granted.session, granted.nonce);
  }

  /** Each refresh token works once. A second use ends the session, as the realm has it. */
  #refresh(sent: URLSearchParams): Answered {
    const known = this.#refreshTokens.get(needed(sent, "refresh_token"));
    if (known === undefined)
      throw new Error("the refresh_token is none of ours");
    if (this.#refusesRefresh || !this.#sessions.has(known.session.id))
      return refusal(400, "invalid_grant");
    if (known.used) {
      this.#sessions.delete(known.session.id);
      return refusal(400, "invalid_grant");
    }
    known.used = true;
    return this.#tokensFor(known.session);
  }

  #tokensFor(session: BrowserSession, nonce?: string): Answered {
    const { subject, name, email } = session.person;
    const { access, refresh } = this.#lifetimes;
    const now = Math.floor((Date.now() + this.#ahead) / 1000);
    const common = {
      iss: this.issuer,
      sub: subject,
      azp: CLIENT,
      sid: session.id,
      iat: now,
    };
    const accessToken = this.#sign(
      { typ: "at+jwt" },
      {
        ...common,
        jti: randomUUID(),
        aud: ["portled-api"],
        roles: ["portled-user"],
        exp: now + (access ?? LIFETIMES.access),
      },
    );
    const idToken = this.#sign(
      { typ: "JWT" },
      {
        ...common,
        jti: randomUUID(),
        aud: CLIENT,
        exp: now + LIFETIMES.access,
        nonce: this.#changedNonce ?? nonce,
        ...(name !== null && { name }),
        email,
        preferred_username: email,
      },
      this.#signsWithUnpublishedKey,
    );
    // Only Keycloak reads it, and signs it with a key that nobody else has.
    const refreshToken = opaque({
      ...common,
      jti: randomUUID(),
      exp: now + refresh,
    });
    this.#refreshTokens.set(refreshToken, { session, used: false });
    this.#issued.push(accessToken, idToken, refreshToken);
    return json(200, {
      access_token: accessToken,
      ...(access !== null && { expires_in: access }),
      refresh_token: refreshToken,
      refresh_expires_in: refresh,
      id_token: idToken,
      token_type: "Bearer",
      session_state: session.id,
      scope: "openid profile email",
    });
  }

  #revoke({ sent }: Asked): Answered {
    if (!this.#knowsClient(sent)) return refusal(401, "invalid_client");
    const token = needed(sent, "token");
    const known = this.#refreshTokens.get(token);
    if (known === undefined) throw new Error("the token is none of ours");
    this.#revoked.push(token);
    known.used = true;
    const { id, person } = known.session;
    if (!this.#shared.has(person.subject)) this.#sessions.delete(id);
    return { status: 200 };
  }

  #endSession({ sent, session }: Asked): Answered {
    expectSent(sent, "client_id", CLIENT);
    expectSent(
      sent,
      "post_logout_redirect_uri",
      this.#registered("/signed-out"),
    );
    if (sent.has("id_token_hint"))
      throw new Error("an id_token_hint puts a token into an address");
    const back = needed(sent, "post_logout_redirect_uri");
    if (session === undefined) return redirect(back);
    return {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8" },
      // The icon keeps a browser from asking for one, which the public address doesn't serve.
      body: `<!doctype html><html lang="en"><head><title>Logging out</title><link rel="icon" href="data:,"></head><body>
        <h1>Do you want to log out?</h1>
        <form method="post" action="${PROTOCOL}/logout/logout-confirm">
        <input type="hidden" name="back" value="${back}"><button>Logout</button></form></body></html>`,
    };
  }

  #confirmTheEnd({ sent, session }: Asked): Answered {
    if (session !== undefined) this.#sessions.delete(session.id);
    return redirect(needed(sent, "back"));
  }

  /** Unless the test has changed it, another secret than ours is a mistake of the caller. */
  #knowsClient(sent: URLSearchParams): boolean {
    expectSent(sent, "client_id", CLIENT);
    if (needed(sent, "client_secret") === this.#secret) return true;
    if (this.#secret === this.#ownSecret)
      throw new Error("the client_secret is wrong");
    return false;
  }

  #registered(path: string): string {
    if (this.#publicUrl === undefined)
      throw new Error("the test didn't say where portled-ui is");
    return `${this.#publicUrl}${path}`;
  }

  #sign(header: object, claims: object, wrongKey = false): string {
    if (wrongKey) unpublished ??= newKeys().privateKey;
    const key = wrongKey && unpublished ? unpublished : PUBLISHED.privateKey;
    const content = `${part({ ...header, alg: "RS256", kid: KEY_ID })}.${part(claims)}`;
    const signature = sign("sha256", Buffer.from(content), key);
    return `${content}.${signature.toString("base64url")}`;
  }
}

function newSecret(): string {
  return randomBytes(24).toString("base64url");
}

function publishedKey(): object {
  return {
    ...PUBLISHED.publicKey.export({ format: "jwk" }),
    kid: KEY_ID,
    alg: "RS256",
    use: "sig",
  };
}

function part(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function opaque(claims: object): string {
  const content = `${part({ alg: "HS512", typ: "JWT" })}.${part(claims)}`;
  const signature = createHmac("sha512", randomBytes(64)).update(content);
  return `${content}.${signature.digest("base64url")}`;
}

function needed(sent: URLSearchParams, name: string): string {
  const [value, ...others] = sent.getAll(name);
  if (value === undefined || value === "" || others.length > 0)
    throw new Error(`${name} has to be there once`);
  return value;
}

function expectSent(
  sent: URLSearchParams,
  name: string,
  expected: string,
): void {
  if (needed(sent, name) !== expected)
    throw new Error(`${name} has to be ${expected}`);
}

function json(status: number, body: object): Answered {
  return {
    status,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  };
}

/** As OAuth writes it. The description is for a log, and must not get into ours. */
function refusal(status: number, error: string): Answered {
  return json(status, { error, error_description: "Only for Keycloak's log" });
}

function redirect(
  location: string,
  headers: Record<string, string> = {},
): Answered {
  return { status: 302, headers: { location, ...headers } };
}
