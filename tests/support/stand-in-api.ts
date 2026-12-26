// Stands in for portled-api over real HTTP (docs/testing.md, "Stand-ins"). A test says what it answers. It checks every
// request and every answer against the contract, and calculates nothing.

import { once } from "node:events";
import { readFileSync } from "node:fs";
import {
  createServer,
  type IncomingHttpHeaders,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { text } from "node:stream/consumers";

import { Ajv2020 } from "ajv/dist/2020.js";

import type {
  Calls,
  ErrorDetail,
  ErrorEnvelope,
  ErrorReason,
} from "../../app/contract/api";
import { isCalendarDate } from "../../app/dates/business-date";

/** A call below /api/v1, such as "GET /accounts/{account_id}". */
type Call = Exclude<keyof Calls, "GET /health/ready">;
type Answers<C extends Call> = Calls[C]["answers"];
type SuccessStatus<C extends Call> = {
  [Status in keyof Answers<C>]: Status extends number
    ? `${Status}` extends `2${string}`
      ? Status
      : never
    : never;
}[keyof Answers<C>];
/** The body of the call's one 2xx status. */
type Success<C extends Call> = Answers<C>[SuccessStatus<C>];
type RefusalStatus<C extends Call> = Exclude<
  keyof Answers<C>,
  SuccessStatus<C>
>;

interface ReceivedRequest {
  call: Call;
  path: Record<string, string>;
  query: Record<string, string>;
  /** Without `authorization`. */
  headers: Record<string, string>;
  /** The parsed JSON, or undefined without a body. */
  body: unknown;
  /** The client's port, which tells one connection from another. */
  connection: number | undefined;
}

type Headers = Readonly<Record<string, string>>;

/** What a request that is being held up lets the test wait for. */
interface Held {
  /** Resolves when the request has come. */
  reached: Promise<void>;
  /** Resolves when its connection has closed. Until the test ends it, only the client does that. */
  left: Promise<void>;
}

interface Person {
  /**
   * The body of the call's one 2xx status, or a function that gives it for a request, or throws a `Refusal`. The last
   * one counts. `headers` are what the contract lacks, such as the type of a file. With `transfer-encoding: chunked`
   * the length isn't told. A `Refusal` has none of them.
   */
  answers<C extends Call>(
    call: C,
    body: Success<C> | ((request: ReceivedRequest) => Success<C>),
    headers?: Headers,
  ): void;
  /** An error envelope. `details` are the other fields of the contract's ErrorDetail, and `headers` what it lacks. */
  refuses<C extends Call>(
    call: C,
    status: RefusalStatus<C>,
    reason: ErrorReason,
    details?: Details,
    headers?: Headers,
  ): void;
  /** An answer outside the contract, such as a proxy's 502. It is sent as it is, and nothing checks it. */
  sends(call: Call, status: number, body: string, headers?: Headers): void;
}

/** What the next request of a call meets. */
interface Obstacle {
  call: Call;
  kind: "hang" | "close" | "hold" | "cut";
  reach: () => void;
  leave: () => void;
  released: Promise<void>;
}

/** What a person gets for a call. */
interface Prepared {
  give: (request: ReceivedRequest) => Given;
}
interface Given {
  status: number;
  headers: Headers;
  body: string | Uint8Array;
}

type Details = Partial<Omit<ErrorDetail, "reason" | "message">>;

/** What a function that answers throws to refuse this one request. */
export class Refusal extends Error {
  readonly status: number;
  readonly reason: ErrorReason;
  readonly details: Details;

  constructor(status: number, reason: ErrorReason, details: Details = {}) {
    super(`refuses with ${status} ${reason}`);
    this.status = status;
    this.reason = reason;
    this.details = details;
  }
}

interface Schema {
  type?: string;
}
type Content = Record<string, { schema: Schema }>;
interface Operation {
  parameters?: {
    name: string;
    in: "path" | "query" | "header";
    required: boolean;
    schema: Schema;
  }[];
  requestBody?: { content: Content };
  responses: Record<string, { content: Content }>;
}
interface Contract {
  paths: Record<string, Record<string, Operation>>;
}

/** A call of the contract, and the JSON pointer to it. */
interface Route {
  call: Call;
  method: string;
  /** The parts of its path, "accounts" and "{account_id}". */
  parts: string[];
  pointer: string;
  operation: Operation;
}

const BASE = "/api/v1";
const JSON_TYPE = "application/json";
const FILE_TYPE = "application/octet-stream";

const source = readFileSync(
  join(import.meta.dirname, "../../docs/contracts/portled-api-v1.json"),
  "utf8",
);
// Our own copy of the contract. The generator of the types has read each construct in it.
const contract = JSON.parse(source) as Contract;

const ajv = new Ajv2020({
  strict: true,
  formats: {
    date: isCalendarDate,
    "date-time":
      /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d{1,6})?Z$/,
    uuid: /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i,
    binary: true,
  },
});
// They are no keywords of JSON Schema. The first four are the document around the schemas.
ajv.addVocabulary(["openapi", "info", "paths", "components", "discriminator"]);
ajv.addSchema(contract, "request");
// The contract lets an answer grow. In a test an unknown field is a misspelt one, or one of a newer contract.
ajv.addSchema(
  JSON.parse(source, (_key, value: unknown) =>
    isOpenObject(value) ? { ...value, additionalProperties: false } : value,
  ) as Contract,
  "answer",
);

const ROUTES: readonly Route[] = Object.entries(contract.paths)
  .filter(([path]) => path.startsWith(`${BASE}/`))
  .flatMap(([path, operations]) =>
    Object.entries(operations).map(([method, operation]) => ({
      // The types name the calls in the same way.
      call: `${method.toUpperCase()} ${path.slice(BASE.length)}` as Call,
      method: method.toUpperCase(),
      parts: path.split("/"),
      pointer: pointer("paths", path, method),
      operation,
    })),
  );

export class StandInApi {
  /** "http://127.0.0.1:<free port>", without /api/v1. */
  readonly url: string;
  readonly #server: Server;
  readonly #port: number;
  readonly #prepared = new Map<string, Map<Call, Prepared>>();
  readonly #requests = new Map<string, ReceivedRequest[]>();
  readonly #refusedTokens = new Set<string>();
  #obstacles: Obstacle[] = [];
  #broken: string[] = [];

  static async start(): Promise<StandInApi> {
    const server = createServer();
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    return new StandInApi(server);
  }

  private constructor(server: Server) {
    this.#server = server;
    // A server that listens on a port has an address with it.
    this.#port = (server.address() as AddressInfo).port;
    this.url = `http://127.0.0.1:${this.#port}`;
    server.on("request", (request, response) => {
      void this.#receive(request, response);
    });
  }

  /** What one person gets, who is the `sub` of the bearer token. */
  for(person: string): Person {
    const prepare = (call: Call, prepared: Prepared) => {
      const calls = this.#prepared.get(person) ?? new Map<Call, Prepared>();
      this.#prepared.set(person, calls.set(call, prepared));
    };
    return {
      answers: (call, body, headers = {}) => {
        const route = routeOf(call);
        const status = Object.keys(route.operation.responses).find((it) =>
          it.startsWith("2"),
        );
        prepare(call, prepared(route, Number(status), body, headers));
      },
      refuses: (call, status, reason, details, headers = {}) => {
        const envelope = envelopeOf(reason, details);
        prepare(
          call,
          prepared(routeOf(call), Number(status), envelope, headers),
        );
      },
      sends: (call, status, body, headers = {}) => {
        const answer = { "content-type": JSON_TYPE, ...headers };
        prepare(call, { give: () => ({ status, headers: answer, body }) });
      },
    };
  }

  /** Each request with exactly this token gets `401` from now on, as one that has run out. */
  refusesToken(token: string): void {
    this.#refusedTokens.add(token);
  }

  /** What came from a person and held to the contract, in its order. */
  requests(person: string): readonly ReceivedRequest[] {
    return [...(this.#requests.get(person) ?? [])];
  }

  /** From now on nothing listens on the port. Open connections are closed. */
  async refuseConnections(): Promise<void> {
    const closed = once(this.#server, "close");
    this.#server.close();
    this.#server.closeAllConnections();
    await closed;
  }

  /** Listens on the same port again. */
  async acceptConnections(): Promise<void> {
    this.#server.listen(this.#port, "127.0.0.1");
    await once(this.#server, "listening");
  }

  /** The next request of the call gets no answer, and its connection stays open. */
  hangAfterRequest(call: Call): Held {
    return this.#hinder(call, "hang");
  }

  /** The next request of the call is read whole, and then its connection is closed without an answer. */
  closeAfterRequest(call: Call): Held {
    return this.#hinder(call, "close");
  }

  /** The next request of the call gets its status, its headers and the start of its body. The rest waits for `release`. */
  holdBody(call: Call): Held & { release(): void } {
    return this.#hinder(call, "hold");
  }

  /** The next request of the call gets its status, its headers and the start of its body. Then its connection closes. */
  cutBody(call: Call): Held {
    return this.#hinder(call, "cut");
  }

  /** Throws an error that names everything that broke the contract since the last check, and forgets it. */
  check(): void {
    const broken = this.#broken;
    this.#broken = [];
    if (broken.length > 0) throw new Error(broken.join("\n"));
  }

  /** Closes the server and all connections, then does what `check` does. */
  async stop(): Promise<void> {
    if (this.#server.listening) await this.refuseConnections();
    this.check();
  }

  #hinder(call: Call, kind: Obstacle["kind"]) {
    const reached = Promise.withResolvers<undefined>();
    const left = Promise.withResolvers<undefined>();
    const released = Promise.withResolvers<undefined>();
    this.#obstacles.push({
      call,
      kind,
      reach: () => {
        reached.resolve(undefined);
      },
      leave: () => {
        left.resolve(undefined);
      },
      released: released.promise,
    });
    return {
      reached: reached.promise,
      left: left.promise,
      release: () => {
        released.resolve(undefined);
      },
    };
  }

  async #receive(
    request: IncomingMessage,
    response: ServerResponse,
  ): Promise<void> {
    let content: string;
    try {
      content = await text(request);
    } catch {
      // The client left in the middle of its request, so nobody hears an answer.
      return;
    }
    const [pathname = "", ...query] = (request.url ?? "").split("?");
    let name = `${request.method ?? ""} ${pathname}`;
    try {
      const person = personOf(request.headers.authorization);
      const route = ROUTES.find(
        (it) => it.method === request.method && pathOf(it, pathname),
      );
      if (route === undefined)
        throw new Error(`the contract has no such call below ${BASE}`);
      name = route.call;

      const obstacle = this.#obstacles.find((it) => it.call === route.call);
      this.#obstacles = this.#obstacles.filter((it) => it !== obstacle);
      if (obstacle) response.once("close", obstacle.leave);
      let received: ReceivedRequest;
      try {
        received = {
          call: route.call,
          path: checkedPath(route, pathname),
          query: checkedQuery(route, new URLSearchParams(query.join("?"))),
          headers: checkedHeaders(route, request.headers),
          body: checkedBody(route, request.headers["content-type"], content),
          connection: request.socket.remotePort,
        };
        const requests = this.#requests.get(person) ?? [];
        this.#requests.set(person, [...requests, received]);
      } finally {
        obstacle?.reach();
      }
      if (obstacle?.kind === "hang") return;
      if (obstacle?.kind === "close") {
        request.socket.destroy();
        return;
      }

      const { authorization = "" } = request.headers;
      const answer = this.#refusedTokens.has(authorization.split(" ")[1] ?? "")
        ? prepared(route, 401, envelopeOf("invalid_token"))
        : this.#prepared.get(person)?.get(route.call);
      if (answer === undefined)
        throw new Error(`the test prepared no answer for ${person}`);
      const { status, headers, body: whole } = answer.give(received);
      let body = typeof whole === "string" ? Buffer.from(whole) : whole;
      response.writeHead(status, {
        ...headers,
        // Node.js sends a body in pieces if the test says so, and then nothing tells its length.
        ...(headers["transfer-encoding"] === undefined && {
          "content-length": body.length,
        }),
      });
      if (obstacle !== undefined) {
        const half = Math.ceil(body.length / 2);
        // It has left once this resolves, so closing the connection can't take it back.
        await new Promise<void>((resolve) => {
          response.write(body.subarray(0, half), () => {
            resolve();
          });
        });
        if (obstacle.kind === "cut") {
          request.socket.destroy();
          return;
        }
        await obstacle.released;
        body = body.subarray(half);
      }
      response.end(body);
    } catch (error) {
      // The request comes from another process, so the test hears of it from `check`.
      const problem = `${name}: ${messageOf(error)}`;
      this.#broken.push(problem);
      response.writeHead(501, { "content-type": "text/plain; charset=utf-8" });
      response.end(problem);
    }
  }
}

function envelopeOf(reason: ErrorReason, details: Details = {}): ErrorEnvelope {
  return {
    error: {
      reason,
      message: "Only for whoever reads the log",
      fields: [],
      ...details,
    },
  };
}

/** A body is checked here and now, and what a function gives once it gives it. */
function prepared(
  route: Route,
  status: number,
  body: unknown,
  headers: Headers = {},
): Prepared {
  if (typeof body === "function") {
    // `answers` takes no other function.
    const give = body as (request: ReceivedRequest) => unknown;
    return {
      give: (request) => {
        try {
          return given(route, status, give(request), headers);
        } catch (error) {
          if (!(error instanceof Refusal)) throw error;
          const envelope = envelopeOf(error.reason, error.details);
          return given(route, error.status, envelope);
        }
      },
    };
  }
  try {
    const answer = given(route, status, body, headers);
    return { give: () => answer };
  } catch (error) {
    throw new Error(`${route.call}: ${messageOf(error)}`, { cause: error });
  }
}

/** An answer that holds to the contract: the bytes of a file, or JSON. */
function given(
  route: Route,
  status: number,
  body: unknown,
  headers: Headers = {},
): Given {
  const content = route.operation.responses[status]?.content;
  if (content?.[FILE_TYPE]) {
    if (!(body instanceof Uint8Array))
      throw new Error(`the answer ${status} has to be bytes`);
    return { status, headers: { "content-type": FILE_TYPE, ...headers }, body };
  }
  if (!content?.[JSON_TYPE])
    throw new Error(`the contract has no answer ${status}`);
  const json = JSON.stringify(body);
  const place = ["responses", `${status}`, "content", JSON_TYPE, "schema"];
  check(
    `the answer ${status}`,
    `answer#${route.pointer}${pointer(...place)}`,
    // As it arrives: a field that is undefined isn't sent.
    JSON.parse(json),
  );
  return {
    status,
    headers: { "content-type": JSON_TYPE, ...headers },
    body: json,
  };
}

function routeOf(call: Call): Route {
  const route = ROUTES.find((it) => it.call === call);
  if (route === undefined)
    throw new Error(`${call}: the contract has no such call below ${BASE}`);
  return route;
}

/** The path parameters, as they were sent, or undefined if the path is another one. */
function pathOf(
  { parts }: Route,
  pathname: string,
): Record<string, string> | undefined {
  const sent = pathname.split("/");
  const isParameter = (part: string) => part.startsWith("{");
  if (
    sent.length !== parts.length ||
    !parts.every((part, index) => isParameter(part) || part === sent[index])
  )
    return undefined;
  return Object.fromEntries(
    parts.flatMap((part, index) =>
      isParameter(part) ? [[part.slice(1, -1), sent[index] ?? ""]] : [],
    ),
  );
}

function checkedPath(route: Route, pathname: string): Record<string, string> {
  const path = Object.fromEntries(
    Object.entries(pathOf(route, pathname) ?? {}).map(([name, value]) => [
      name,
      decodeURIComponent(value),
    ]),
  );
  checkParameters(route, "path", (name) => path[name]);
  return path;
}

function checkedQuery(
  route: Route,
  sent: URLSearchParams,
): Record<string, string> {
  const known = route.operation.parameters ?? [];
  for (const name of sent.keys()) {
    if (!known.some((it) => it.in === "query" && it.name === name))
      throw new Error(`the query parameter ${name} isn't in the contract`);
    if (sent.getAll(name).length > 1)
      throw new Error(`the query parameter ${name} is there more than once`);
  }
  checkParameters(route, "query", (name) => sent.get(name) ?? undefined);
  return Object.fromEntries(sent);
}

function checkedHeaders(
  route: Route,
  sent: IncomingHttpHeaders,
): Record<string, string> {
  const headers = Object.fromEntries(
    Object.entries(sent)
      .filter(([name]) => name !== "authorization")
      .map(([name, value]) => [name, String(value)]),
  );
  checkParameters(route, "header", (name) => headers[name.toLowerCase()]);
  return headers;
}

function checkParameters(
  { pointer: call, operation }: Route,
  where: "path" | "query" | "header",
  valueOf: (name: string) => string | undefined,
): void {
  for (const [index, it] of (operation.parameters ?? []).entries()) {
    if (it.in !== where) continue;
    const what = `the ${where === "header" ? where : `${where} parameter`} ${it.name}`;
    const value = valueOf(it.name);
    if (value === undefined) {
      if (it.required) throw new Error(`${what} is missing`);
      continue;
    }
    check(
      what,
      `request#${call}${pointer("parameters", `${index}`, "schema")}`,
      valueIn(it.schema, value),
    );
  }
}

/** An address holds text only. What isn't written as the schema's type stays text, and is refused. */
function valueIn({ type }: Schema, text: string): string | number | boolean {
  if (type === "integer" && /^-?\d+$/.test(text)) return Number(text);
  if (type === "boolean" && /^(true|false)$/.test(text)) return text === "true";
  return text;
}

function checkedBody(
  { pointer: call, operation }: Route,
  type = "",
  content: string,
): unknown {
  if (operation.requestBody === undefined) {
    if (content !== "") throw new Error("the call takes no body");
    return undefined;
  }
  if (!operation.requestBody.content[JSON_TYPE])
    throw new Error("the stand-in takes JSON only, so far");
  if (content === "") throw new Error("the body is missing");
  if (type.split(";")[0]?.trim().toLowerCase() !== JSON_TYPE)
    throw new Error(`the body isn't sent as ${JSON_TYPE}`);
  let body: unknown;
  try {
    body = JSON.parse(content);
  } catch {
    throw new Error("the body isn't JSON");
  }
  const place = ["requestBody", "content", JSON_TYPE, "schema"];
  check("the body", `request#${call}${pointer(...place)}`, body);
  return body;
}

/** Throws what the schema at this place has against the value. */
function check(what: string, schema: string, value: unknown): void {
  const validate = ajv.getSchema(schema);
  if (validate === undefined) throw new Error(`there is no schema ${schema}`);
  if (validate(value)) return;
  const problems = (validate.errors ?? []).map(
    ({ instancePath, message = "", params }) => {
      const { additionalProperty: name } = params;
      const extra = typeof name === "string" ? `: ${name}` : "";
      return [instancePath, `${message}${extra}`]
        .filter((it) => it !== "")
        .join(" ");
    },
  );
  throw new Error(`${what} ${problems.join(", ")}`);
}

/** The `sub` of a bearer token, which isn't checked. */
function personOf(authorization = ""): string {
  const [, claims = ""] =
    /^Bearer [\w-]+\.([\w-]+)\.[\w-]*$/.exec(authorization) ?? [];
  try {
    const { sub } = JSON.parse(Buffer.from(claims, "base64url").toString()) as {
      sub?: unknown;
    };
    if (typeof sub === "string" && sub !== "") return sub;
  } catch {
    // It is no token, or none that can be read.
  }
  throw new Error("there is no bearer token with a person as its sub");
}

/** An object that names its properties, and says nothing about further ones. */
function isOpenObject(schema: unknown): schema is object {
  return (
    typeof schema === "object" &&
    schema !== null &&
    "type" in schema &&
    schema.type === "object" &&
    "properties" in schema &&
    !("additionalProperties" in schema)
  );
}

/** A JSON pointer as the fragment of an address, which takes no braces. */
function pointer(...parts: string[]): string {
  return parts
    .map((part) => part.replaceAll("~", "~0").replaceAll("/", "~1"))
    .map((part) => `/${encodeURIComponent(part)}`)
    .join("");
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
