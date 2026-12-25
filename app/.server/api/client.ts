// The one way to call portled-api (docs/architecture.md, "Calls to portled-api"). It knows how long to wait, what may
// be repeated, and what it means when no answer comes.

import { Agent, type Dispatcher, fetch } from "undici";

import type { Calls, ErrorDetail, FieldError } from "../../contract/api";
import { type ApiFailure, log } from "../log";
import {
  ApiRefused,
  ApiUnreachable,
  OutcomeUnknown,
  SessionEnded,
} from "./results";

/** In milliseconds. `read` and `change` are the time in all: tokens, a repeat and the body included. */
export interface ApiLimits {
  connect: number;
  read: number;
  change: number;
}
const LIMITS: ApiLimits = { connect: 2_000, read: 15_000, change: 30_000 };

/** Gives the access token of one session. The session has this shape, and needs to know nothing of this module. */
export interface TokenSource {
  /**
   * A token to send, or `null` if there is none to be had. `refused` is the one that the API has just answered with
   * `401`, so a new one is needed, whatever its age. What it throws reaches the caller as it is. Nothing was saved then.
   */
  accessToken(refused?: string): Promise<string | null>;
}

/** For whom a call is made, and in which request. */
interface ApiCaller {
  tokens: TokenSource;
  requestId: string;
}

// Readiness is outside /api/v1. Files and a commit are kinds with other limits, which come with their first use.
type Read = Exclude<
  Extract<keyof Calls, `GET ${string}`>,
  "GET /health/ready" | "GET /imports/{import_id}/file"
>;
type Change = Exclude<
  keyof Calls,
  `GET ${string}` | "POST /imports" | "POST /imports/{import_id}/commit"
>;
/** Path, query, headers and body, as far as the contract has them for this call. */
type Sent<C extends keyof Calls> = Omit<Calls[C], "answers">;
/** The body of the call's one 2xx status. */
type Answer<C extends keyof Calls> = Calls[C]["answers"][Extract<
  keyof Calls[C]["answers"],
  200 | 201 | 202
>];

/** The calls of one caller. */
export interface CallerApi {
  /** `signal` is that of the browser's request. If it ends the read, the read ends with its reason. */
  read<C extends Read>(
    call: C,
    sent: Sent<C> & { signal?: AbortSignal | undefined },
  ): Promise<Answer<C>>;
  /**
   * Takes no signal on purpose. The browser gives up a request when a person moves on, and that would leave a change
   * whose outcome nobody knows.
   */
  change<C extends Change>(call: C, sent: Sent<C>): Promise<Answer<C>>;
}

/** What the types above say of a call, for the code that is the same for all. */
interface AnyCall {
  path?: Readonly<Record<string, string>>;
  query?: Readonly<Record<string, string | number | boolean>>;
  headers?: Readonly<Record<string, string>>;
  body?: unknown;
}

interface Request {
  method: string;
  /** As the contract writes it, for the log. */
  route: string;
  url: string;
  headers: Readonly<Record<string, string>>;
  body: string | null;
}

/** What is known of one request once it is over. */
interface Exchange {
  /** Whether undici began to write it. If not, nothing was sent. */
  begun: boolean;
  /** `null` if not even the head of an answer came. */
  status: number | null;
  /** Why there is no whole answer that can be read. */
  failure: ApiFailure | null;
  /** The body, or undefined if it isn't JSON. */
  json: unknown;
  retryAfter: string | null;
}

/** Holds the connections, which all callers share. */
export class ApiClient {
  readonly #url: string;
  readonly #limits: ApiLimits;
  readonly #agent: Agent;

  /** `url` is without /api/v1. Shorter limits are for tests. */
  constructor(url: string, limits: Partial<ApiLimits> = {}) {
    this.#url = url;
    this.#limits = { ...LIMITS, ...limits };
    this.#agent = new Agent({ connectTimeout: this.#limits.connect });
  }

  for(caller: ApiCaller): CallerApi {
    return {
      read: async <C extends Read>(
        call: C,
        { signal, ...sent }: Sent<C> & { signal?: AbortSignal | undefined },
      ) =>
        // The contract says so, and nothing here checks the body of a success.
        (await this.#call("read", call, sent, caller, signal)) as Answer<C>,
      change: async <C extends Change>(call: C, sent: Sent<C>) =>
        (await this.#call("change", call, sent, caller)) as Answer<C>,
    };
  }

  async #call(
    kind: "read" | "change",
    call: string,
    sent: AnyCall,
    { tokens, requestId }: ApiCaller,
    browser?: AbortSignal,
  ): Promise<unknown> {
    const request = requestOf(this.#url, call, sent);
    const limit = AbortSignal.timeout(this.#limits[kind]);
    let mayRepeat = kind === "read";
    const ask = async (token: string): Promise<Exchange> => {
      const send = () => this.#send(request, token, requestId, limit, browser);
      let exchange = await send();
      if (mayRepeat && exchange.failure === "no_connection") {
        mayRepeat = false;
        exchange = await send();
      }
      browser?.throwIfAborted();
      return exchange;
    };

    const token = await tokens.accessToken();
    if (token === null) throw new SessionEnded();
    let exchange = await ask(token);
    if (exchange.status === 401) {
      // The API did nothing, so a change may be sent again too.
      const renewed = await tokens.accessToken(token);
      if (renewed === null) throw new SessionEnded();
      exchange = await ask(renewed);
      if (exchange.status === 401) throw new SessionEnded();
    }
    return answerOf(kind, exchange);
  }

  /** One request. It is logged, and never throws. */
  async #send(
    { method, route, url, headers, body }: Request,
    token: string,
    requestId: string,
    limit: AbortSignal,
    browser?: AbortSignal,
  ): Promise<Exchange> {
    const start = performance.now();
    const exchange: Exchange = {
      begun: false,
      status: null,
      failure: null,
      json: undefined,
      retryAfter: null,
    };
    try {
      const response = await fetch(url, {
        method,
        headers: { ...headers, authorization: `Bearer ${token}` },
        body,
        redirect: "manual",
        signal: browser ? AbortSignal.any([limit, browser]) : limit,
        dispatcher: this.#agent.compose(observe(exchange)),
      });
      exchange.retryAfter = response.headers.get("retry-after");
      // Whatever the status is: a connection whose answer isn't read to its end can't be used again.
      exchange.json = jsonOf(await response.text());
      if (response.ok && exchange.json === undefined)
        exchange.failure = "unreadable";
    } catch {
      if (browser?.aborted) exchange.failure = "cancelled";
      else if (limit.aborted) exchange.failure = "time_limit";
      else if (exchange.begun) exchange.failure = "connection_lost";
      else exchange.failure = "no_connection";
    }
    const { status, failure } = exchange;
    log({
      event: "api.request",
      request_id: requestId,
      method,
      route,
      status,
      failure,
      duration_ms: Math.round(performance.now() - start),
      reason: refusalOf(exchange)?.reason ?? null,
    });
    return exchange;
  }
}

/**
 * Notes what undici does with a request. The error of a failed `fetch` can't tell for sure whether anything was sent:
 * there is a code for each way in which a connection can fail to be made, and none if the time in all is over first.
 */
function observe(exchange: Exchange): Dispatcher.DispatcherComposeInterceptor {
  return (dispatch) => (options, handler) => {
    // After a 421 `fetch` sends the request again by itself. No other repeat than ours is wanted.
    if (exchange.begun) throw new Error("A request is sent once");
    return dispatch(options, {
      ...handler,
      onRequestStart(controller, context) {
        exchange.begun = true;
        // The handler keeps its state in `this`, which is this copy of it.
        handler.onRequestStart?.call(this, controller, context);
      },
      onResponseStart(controller, status, headers, message) {
        exchange.status = status;
        handler.onResponseStart?.call(
          this,
          controller,
          status,
          headers,
          message,
        );
      },
    });
  };
}

/** The body of a success, or the error that says what the exchange means for this kind of call. */
function answerOf(kind: "read" | "change", exchange: Exchange): unknown {
  const { begun, status, failure, json, retryAfter } = exchange;
  if (status !== null) {
    if (status >= 200 && status < 300 && failure === null) return json;
    const refusal = refusalOf(exchange);
    // The status alone says that it is refused, also if the body is something else or was cut off.
    if ((status >= 400 && status < 500) || (status === 503 && refusal))
      throw new ApiRefused(status, refusal, retryAfter);
  }
  if (kind === "change" && begun) throw new OutcomeUnknown();
  throw new ApiUnreachable();
}

/** What the API's error envelope says, or `null` if the answer has none. */
function refusalOf({ status, json }: Exchange): ErrorDetail | null {
  if (status === null || status < 400) return null;
  if (!isObject(json) || !isObject(json.error)) return null;
  const { reason, fields } = json.error;
  // It is logged, so it has to be a code and not a sentence.
  if (typeof reason !== "string" || !/^[a-z][a-z0-9_]*$/.test(reason))
    return null;
  if (!Array.isArray(fields) || !fields.every(isFieldError)) return null;
  // The rest is as the contract says, like the body of a success.
  return json.error as unknown as ErrorDetail;
}

function isFieldError(value: unknown): value is FieldError {
  return (
    isObject(value) &&
    typeof value.path === "string" &&
    typeof value.reason === "string"
  );
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function jsonOf(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** `call` is a name of the contract, such as "GET /accounts/{account_id}". */
function requestOf(
  origin: string,
  call: string,
  { path = {}, query = {}, headers = {}, body }: AnyCall,
): Request {
  const [method = "", template = ""] = call.split(" ");
  const route = `/api/v1${template}`;
  const url = new URL(
    route.replace(/\{(\w+)\}/g, (_, name: string) =>
      pathPart(name, path[name]),
    ),
    origin,
  );
  for (const [name, value] of Object.entries(query))
    url.searchParams.set(name, String(value));
  return {
    method,
    route,
    url: url.href,
    headers: {
      accept: "application/json",
      ...(body !== undefined && { "content-type": "application/json" }),
      ...headers,
    },
    body: body === undefined ? null : JSON.stringify(body),
  };
}

/** An address drops an empty part, `.` and `..`, even encoded, and would name another call. */
function pathPart(name: string, value = ""): string {
  if (/^\.{0,2}$/.test(value))
    throw new Error(`${name} can't be part of a path`);
  return encodeURIComponent(value);
}
