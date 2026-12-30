// The one way to call portled-api (docs/architecture.md, "Calls to portled-api"). It knows how long to wait, what may
// be repeated, and what it means when no answer comes.

import type { ReadableStream as NodeStream } from "node:stream/web";

import { Agent, buildConnector, type Dispatcher, errors, fetch } from "undici";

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
  /** Per-attempt pre-connect stall budget before trying a fresh socket within `connect`. */
  connectAttempt?: number;
  read: number;
  change: number;
  /** The time until the first byte, tokens included, and then that from one piece of the file to the next. */
  download: number;
}
const LIMITS: ApiLimits = {
  connect: 2_000,
  read: 15_000,
  change: 30_000,
  download: 30_000,
};
/** In milliseconds. A loopback SYN drop stalls connect() without sending anything, so retry on a fresh socket. */
const CONNECT_ATTEMPT_MS = 500;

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

type Kind = "read" | "change" | "download";
type Download = "GET /imports/{import_id}/file";
// Readiness is outside /api/v1. An upload and a commit are kinds with other limits, which come with their first use.
type Read = Exclude<
  Extract<keyof Calls, `GET ${string}`>,
  "GET /health/ready" | Download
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
  /**
   * Answers once the first bytes are there. `size` is how many bytes the file has, as the API says elsewhere: with any
   * other number it isn't the file. `signal` ends it as it ends a read, also in the middle of the file.
   */
  download<C extends Download>(
    call: C,
    sent: Sent<C> & { size: number; signal?: AbortSignal | undefined },
  ): Promise<ApiFile>;
}

/** A file on its way. */
export interface ApiFile {
  /** What the API calls it, or `null` if it doesn't. */
  contentType: string | null;
  /**
   * Ends with an error if the rest of the file doesn't come, or isn't the rest of it. Whoever doesn't read it to its end
   * has to cancel it.
   */
  body: ReadableStream<Uint8Array>;
}

/** What the types above say of a call, for the code that is the same for all. */
interface AnyCall {
  path?: Readonly<Record<string, string>>;
  query?: Readonly<Record<string, string | number | boolean>>;
  headers?: Readonly<Record<string, string>>;
  body?: unknown;
  size?: number;
}

interface Request {
  method: string;
  /** As the contract writes it, for the log. */
  route: string;
  url: string;
  headers: Readonly<Record<string, string>>;
  body: string | null;
  /** The bytes of the file that it asks for, or `null` if it asks for none. */
  size: number | null;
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
  /** The body of a download that has begun. */
  file: ApiFile | null;
  retryAfter: string | null;
}

/** Holds the connections, which all callers share. */
export class ApiClient {
  readonly #url: string;
  readonly #limits: ApiLimits;
  readonly #agent: Agent;

  /** `url` is without /api/v1. Shorter limits and custom connector are for tests. */
  constructor(
    url: string,
    limits: Partial<ApiLimits> = {},
    connect?: buildConnector.connector,
  ) {
    this.#url = url;
    this.#limits = { ...LIMITS, ...limits };
    this.#agent = new Agent({
      connectTimeout: this.#limits.connect,
      connect: retryingConnector(
        this.#limits.connect,
        this.#limits.connectAttempt ?? CONNECT_ATTEMPT_MS,
        connect,
      ),
    });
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
      download: async <C extends Download>(
        call: C,
        {
          signal,
          ...sent
        }: Sent<C> & { size: number; signal?: AbortSignal | undefined },
      ) => {
        // Not compressed, so that `Content-Length` is the length of the file.
        const headers = { accept: "*/*", "accept-encoding": "identity" };
        const asked = { ...sent, headers };
        // `answerOf` gives nothing else for a download.
        return (await this.#call(
          "download",
          call,
          asked,
          caller,
          signal,
        )) as ApiFile;
      },
    };
  }

  #call(
    kind: Kind,
    call: string,
    sent: AnyCall,
    caller: ApiCaller,
    browser?: AbortSignal,
  ): Promise<unknown> {
    const request = requestOf(this.#url, call, sent);
    const limit = new Limit(this.#limits[kind]);
    return limit.during(this.#ask(kind, request, caller, limit, browser));
  }

  async #ask(
    kind: Kind,
    request: Request,
    { tokens, requestId }: ApiCaller,
    limit: Limit,
    browser?: AbortSignal,
  ): Promise<unknown> {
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

  /** One request. It is logged once it is over, and never throws. */
  async #send(
    { method, route, url, headers, body, size }: Request,
    token: string,
    requestId: string,
    limit: Limit,
    browser?: AbortSignal,
  ): Promise<Exchange> {
    const start = performance.now();
    const exchange: Exchange = {
      begun: false,
      status: null,
      failure: null,
      json: undefined,
      file: null,
      retryAfter: null,
    };
    const whyBroken = (): ApiFailure => {
      if (browser?.aborted) return "cancelled";
      if (limit.signal.aborted) return "time_limit";
      return exchange.begun ? "connection_lost" : "no_connection";
    };
    const over = (failure: ApiFailure | null) => {
      exchange.failure = failure;
      log({
        event: "api.request",
        request_id: requestId,
        method,
        route,
        status: exchange.status,
        failure,
        duration_ms: Math.round(performance.now() - start),
        reason: refusalOf(exchange)?.reason ?? null,
      });
    };
    try {
      const response = await fetch(url, {
        method,
        headers: { ...headers, authorization: `Bearer ${token}` },
        body,
        redirect: "manual",
        signal: browser
          ? AbortSignal.any([limit.signal, browser])
          : limit.signal,
        dispatcher: this.#agent.compose(observe(exchange)),
      });
      if (size !== null && response.ok) {
        const length = response.headers.get("content-length");
        const mayBeWhole =
          response.status === 200 &&
          (length === null || length === String(size));
        // undici's type leaves open what a body is made of.
        const source = response.body as NodeStream<Uint8Array> | null;
        const file =
          mayBeWhole && source !== null
            ? await passedOn(source, size, limit, whyBroken)
            : null;
        if (file === null) {
          await source?.cancel();
          over("unreadable");
          return exchange;
        }
        const contentType = response.headers.get("content-type");
        exchange.file = { contentType, body: file.body };
        void file.ended.then(over);
        return exchange;
      }
      exchange.retryAfter = response.headers.get("retry-after");
      // Whatever the status is: a connection whose answer isn't read to its end can't be used again.
      exchange.json = jsonOf(await response.text());
      over(response.ok && exchange.json === undefined ? "unreadable" : null);
    } catch {
      over(whyBroken());
    }
    return exchange;
  }
}

/**
 * Retries a stalled pre-connect socket on a fresh connection while the connect budget lasts. Nothing has been written
 * before a socket connects, so retrying a dropped loopback SYN is safe for reads, changes and downloads alike.
 */
function retryingConnector(
  connectBudgetMs: number,
  attemptMs: number,
  connectOnce: buildConnector.connector = buildConnector({
    timeout: Math.min(attemptMs, connectBudgetMs),
  }),
): buildConnector.connector {
  return (options, callback) => {
    const deadline = performance.now() + connectBudgetMs;
    const tryOnce = () => {
      let settled = false;
      const remaining = deadline - performance.now();
      const wait = Math.min(attemptMs, Math.max(1, remaining));
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        if (performance.now() < deadline) tryOnce();
        else callback(new errors.ConnectTimeoutError(), null);
      }, wait);
      connectOnce(options, (error, socket) => {
        if (settled) {
          socket?.destroy();
          return;
        }
        clearTimeout(timer);
        settled = true;
        if (error === null) {
          callback(null, socket);
          return;
        }
        const isTimeout =
          "code" in error && error.code === "UND_ERR_CONNECT_TIMEOUT";
        if (isTimeout && performance.now() < deadline) {
          tryOnce();
          return;
        }
        callback(error, null);
      });
    };
    tryOnce();
  };
}

/** Ends a request once something that it waits for has taken too long. */
class Limit {
  readonly #milliseconds: number;
  readonly #end = new AbortController();

  constructor(milliseconds: number) {
    this.#milliseconds = milliseconds;
  }

  get signal(): AbortSignal {
    return this.#end.signal;
  }

  /** The time runs only while this waits. */
  async during<T>(wait: Promise<T>): Promise<T> {
    const timer = setTimeout(() => {
      this.#end.abort();
    }, this.#milliseconds);
    try {
      return await wait;
    } finally {
      clearTimeout(timer);
    }
  }
}

/**
 * A file as it comes, once its first piece is there, or `null` if that already shows that it has another size. Each
 * further piece has the limit for itself. It doesn't run while nobody reads, because then it is the browser that takes
 * its time. `ended` says what became of it: `null` if every byte has come, and none too many.
 */
async function passedOn(
  source: NodeStream<Uint8Array>,
  size: number,
  limit: Limit,
  whyBroken: () => ApiFailure,
): Promise<{
  body: ReadableStream<Uint8Array>;
  ended: Promise<ApiFailure | null>;
} | null> {
  const reader = source.getReader();
  let missing = size;
  const read = async () => {
    const piece = await reader.read();
    if (!piece.done) missing -= piece.value.length;
    return piece;
  };
  let next = await read();
  const hasOtherSize = () => missing < 0 || (next.done && missing > 0);
  if (hasOtherSize()) {
    reader.releaseLock();
    return null;
  }

  // Only the first call of `end` counts.
  const { promise: ended, resolve: end } =
    Promise.withResolvers<ApiFailure | null>();
  // Also when it breaks off while nobody reads.
  reader.closed.catch(() => {
    end(whyBroken());
  });
  const body = new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        if (next.done) {
          end(null);
          controller.close();
          return;
        }
        controller.enqueue(next.value);
        // Never a clean end after a failure: a part of the file would pass for the whole.
        try {
          next = await limit.during(read());
        } catch {
          controller.error(new ApiUnreachable());
          return;
        }
        if (hasOtherSize()) {
          end("unreadable");
          controller.error(new ApiUnreachable());
          await reader.cancel();
        }
      },
      async cancel() {
        end("cancelled");
        await reader.cancel();
      },
    },
    // Nothing is read ahead of the browser but the next piece.
    { highWaterMark: 0 },
  );
  return { body, ended };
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
function answerOf(kind: Kind, exchange: Exchange): unknown {
  const { begun, status, failure, json, file, retryAfter } = exchange;
  if (status !== null) {
    if (status >= 200 && status < 300 && failure === null) return file ?? json;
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
  { path = {}, query = {}, headers = {}, body, size }: AnyCall,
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
    size: size ?? null,
  };
}

/** An address drops an empty part, `.` and `..`, even encoded, and would name another call. */
function pathPart(name: string, value = ""): string {
  if (/^\.{0,2}$/.test(value))
    throw new Error(`${name} can't be part of a path`);
  return encodeURIComponent(value);
}
