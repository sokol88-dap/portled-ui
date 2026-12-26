// The file behind an excerpt, on its way from portled-api through this server to a browser.

import { once } from "node:events";
import { type ClientRequest, type IncomingMessage, request } from "node:http";
import { buffer } from "node:stream/consumers";

import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";

import { signInPath } from "../../app/.server/identity/return-to";
import { reasonText } from "../../app/text/codes";
import { text } from "../../app/text/text";
import { elevenMinutesLater, MOVING_CLOCK } from "../support/moving-clock";
import { hasFile, STATEMENT } from "../support/portfolio";
import { logOf, type Server, startServer } from "../support/server";
import { StandInApi } from "../support/stand-in-api";
import { StandInKeycloak } from "../support/stand-in-keycloak";
import {
  newPerson,
  type Person,
  type Visit,
  Visitor,
} from "../support/visitor";

const PATH = `/statements/${STATEMENT}/file`;
const IMPORT = "GET /imports/{import_id}";
const FILE = "GET /imports/{import_id}/file";
// The stand-in holds back the second half. No text has these bytes.
const [START, END] = [
  Buffer.from([0xff, 0x00, 0x01, 0x02]),
  Buffer.from([0x0d, 0x0a, 0x80, 0xfe]),
];
const PDF = {
  name: "Bank A 2026-10.pdf",
  type: "application/pdf",
  bytes: Buffer.concat([START, END]),
};

let keycloak: StandInKeycloak;
let api: StandInApi;
let server: Server;

beforeAll(async () => {
  [keycloak, api] = await Promise.all([
    StandInKeycloak.start(),
    StandInApi.start(),
  ]);
  server = await startServer(environment(), MOVING_CLOCK);
});

afterEach(async () => {
  await keycloak.reset();
  keycloak.check();
  api.check();
});

afterAll(async () => {
  await server.stop();
  await Promise.all([keycloak.stop(), api.stop()]);
});

function environment(): Record<string, string> {
  return { ...keycloak.environment(), PORTLED_UI_API_URL: api.url };
}

/** Somebody who has signed in and has a statement. */
async function someone(
  file: Partial<Parameters<typeof hasFile>[2]> = {},
  on = server,
): Promise<{ person: Person; visitor: Visitor }> {
  keycloak.serves(on.publicUrl);
  const person = newPerson(api);
  hasFile(api, person, { ...PDF, ...file });
  keycloak.signsIn(person);
  const visitor = new Visitor(on);
  await visitor.signIn();
  return { person, visitor };
}

/** Asks for the file and leaves the rest to the test, unlike `visitor.open`, which reads to the end. */
function begin(visitor: Visitor, method = "GET", on = server): ClientRequest {
  const cookie = visitor.cookie("portled_ui_session") ?? "";
  return request(`${on.publicUrl}${PATH}`, {
    method,
    agent: false,
    headers: { cookie },
  }).end();
}

async function answerTo(outgoing: ClientRequest): Promise<IncomingMessage> {
  const [response] = (await once(outgoing, "response")) as [IncomingMessage];
  return response;
}

/** What comes first. It may arrive in pieces. */
async function startOf(response: IncomingMessage): Promise<Buffer> {
  let start = Buffer.alloc(0);
  while (start.length < START.length) {
    const [piece] = (await once(response, "data")) as [Buffer];
    start = Buffer.concat([start, piece]);
  }
  return start;
}

const callsOf = ({ subject }: Person) =>
  api.requests(subject).map(({ call }) => call);

/** A page in words, and nothing that a browser would save. */
function isPage(visit: Visit, status: number, title: string): void {
  expect(visit.status).toBe(status);
  expect(visit.headers["content-type"]).toBe("text/html; charset=utf-8");
  expect(visit.headers).not.toHaveProperty("content-disposition");
  expect(wordsOf(visit)).toContain(`>${title}</h1>`);
}
const wordsOf = ({ body }: Visit) => body.replaceAll("&#x27;", "'");

test("the browser gets the first bytes while the ledger still holds the last", async () => {
  const { visitor } = await someone();
  const held = api.holdBody(FILE);
  const response = await answerTo(begin(visitor));

  expect(response.statusCode).toBe(200);
  expect(await startOf(response)).toEqual(START);
  expect(response.complete).toBe(false);
  held.release();
  expect(await buffer(response)).toEqual(END);
  expect(response.complete).toBe(true);
});

describe("the headers", () => {
  test("are ours, each of them once", async () => {
    const { visitor } = await someone();
    const response = await answerTo(begin(visitor));
    await buffer(response);

    expect(response.headers).toMatchObject({
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename*=UTF-8''Bank%20A%202026-10.pdf`,
      "x-content-type-options": "nosniff",
      "cache-control": "no-store",
      "cross-origin-resource-policy": "same-origin",
    });
    const names = response.rawHeaders
      .filter((_, index) => index % 2 === 0)
      .map((name) => name.toLowerCase());
    expect(names.sort()).toEqual([...new Set(names)].sort());
  });

  test.each([
    // Express adds the charset. A browser saves the bytes as they are.
    ["text/csv", "text/csv; charset=utf-8"],
    ["application/vnd.ms-excel", "application/vnd.ms-excel"],
    [
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ],
    ["application/octet-stream", "application/octet-stream"],
    // Nothing that a browser would run or show.
    ["text/html", "application/octet-stream"],
    ["constructor", "application/octet-stream"],
  ])("a file of the type %s is sent as %s", async (type, sent) => {
    const { visitor } = await someone({ type });
    const { headers } = await visitor.open(PATH);

    expect(headers["content-type"]).toBe(sent);
  });

  test.each([
    `"Bank A"; filename="other.exe".pdf`,
    "Bank A\r\nSet-Cookie: stolen=1\r\n\r\n.pdf",
    "Выписка за октябрь (1).pdf",
    "50%27 * it's.csv",
    "\u{1F4B6}.csv",
  ])("the name %j arrives whole and as nothing else", async (name) => {
    const { visitor } = await someone({ name });
    const { status, headers } = await visitor.open(PATH);

    expect(status).toBe(200);
    expect(headers).not.toHaveProperty("set-cookie");
    // What RFC 8187 lets stand as it is, and nothing besides.
    const [, encoded = ""] =
      /^attachment; filename\*=UTF-8''((?:[\w!#$&+.^`|~-]|%[\dA-F]{2})+)$/.exec(
        headers["content-disposition"] ?? "",
      ) ?? [];
    expect(decodeURIComponent(encoded)).toBe(name);
  });

  test("a name with half a character doesn't cost the file", async () => {
    const { visitor } = await someone({ name: "Bank \uD83D.csv" });
    const { status, headers } = await visitor.open(PATH);

    expect(status).toBe(200);
    expect(headers["content-disposition"]).toBe(
      "attachment; filename*=UTF-8''Bank%20%EF%BF%BD.csv",
    );
  });

  test("come alone for a HEAD, which ends the request to the ledger", async () => {
    const { visitor } = await someone();
    const held = api.holdBody(FILE);
    const response = await answerTo(begin(visitor, "HEAD"));

    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toBe("application/pdf");
    expect(await buffer(response)).toHaveLength(0);
    await held.left;
  });
});

test("a stream that breaks off isn't a whole file, and the log says so without the name", async () => {
  const own = await startServer(environment());
  const { visitor } = await someone({}, own);
  api.holdBody(FILE);
  const response = await answerTo(begin(visitor, "GET", own));
  await startOf(response);
  await api.refuseConnections();

  await expect(buffer(response)).rejects.toMatchObject({ code: "ECONNRESET" });
  expect(response.complete).toBe(false);
  await api.acceptConnections();

  const lines = await logOf(own);
  expect(
    lines.filter(({ route }) => route === "/api/v1/imports/{import_id}/file"),
  ).toMatchObject([{ status: 200, failure: "connection_lost" }]);
  expect(lines.filter(({ event }) => event === "error.unhandled")).toEqual([]);
  expect(JSON.stringify(lines)).not.toContain("Bank");
});

test("a short file that ends cleanly isn't a whole one either", async () => {
  // Nothing tells its length, so only its end shows it.
  const { visitor } = await someone({
    bytes: START,
    size: PDF.bytes.length,
    headers: { "transfer-encoding": "chunked" },
  });
  const response = await answerTo(begin(visitor));

  await expect(buffer(response)).rejects.toMatchObject({ code: "ECONNRESET" });
  expect(response.complete).toBe(false);
});

describe("a person who goes away ends the request to the ledger", () => {
  test("before its first byte", async () => {
    const { visitor } = await someone();
    const held = api.hangAfterRequest(FILE);
    const outgoing = begin(visitor);
    outgoing.once("error", () => undefined);
    await held.reached;
    outgoing.destroy();

    await held.left;
  });

  test("in the middle of the file", async () => {
    const { visitor } = await someone();
    const held = api.holdBody(FILE);
    const response = await answerTo(begin(visitor));
    await startOf(response);
    response.destroy();

    await held.left;
  });
});

describe("a page in words and no file", () => {
  test("for another person's import, or for what can't be one", async () => {
    const { person, visitor } = await someone();
    const { visitor: owner } = await someone();
    // The stand-in knows the first person's statement no longer. The other one still has theirs.
    api.for(person.subject).refuses(IMPORT, 404, "not_found");

    isPage(await visitor.open(PATH), 404, text("error.not_found"));
    expect((await owner.open(PATH)).status).toBe(200);
    const before = callsOf(person).length;
    for (const path of ["/statements/1/file", "/statements/constructor/file"])
      isPage(await visitor.open(path), 404, text("error.not_found"));
    expect(callsOf(person)).toHaveLength(before);
    expect(callsOf(person)).not.toContain(FILE);
  });

  test.each([
    ["original_unavailable", 409],
    ["object_store_unavailable", 503],
  ] as const)("for %s", async (reason, status) => {
    const { person, visitor } = await someone();
    api.for(person.subject).refuses(FILE, status, reason);
    const visit = await visitor.open(PATH);

    isPage(visit, status, text("error.general"));
    expect(wordsOf(visit)).toContain(reasonText(reason));
    expect(wordsOf(visit)).toContain(text("action.try_again"));
  });

  test.each([IMPORT, FILE] as const)(
    "if the ledger gives no answer to %s",
    async (call) => {
      const { visitor } = await someone();
      api.closeAfterRequest(call);

      isPage(await visitor.open(PATH), 503, text("ledger.unreachable"));
    },
  );

  test("if the ledger sends another length than it has stored", async () => {
    const { visitor } = await someone({
      bytes: START,
      size: PDF.bytes.length,
    });

    isPage(await visitor.open(PATH), 503, text("ledger.unreachable"));
  });

  test("if the ledger sends a part of the file", async () => {
    const { person, visitor } = await someone();
    api.for(person.subject).sends(FILE, 206, "half", {
      "content-type": "application/pdf",
      "content-range": "bytes 0-3/8",
    });

    isPage(await visitor.open(PATH), 503, text("ledger.unreachable"));
  });

  test("if there is no token now", async () => {
    const { visitor } = await someone();
    await elevenMinutesLater(server, keycloak);
    await keycloak.refuseConnections();

    isPage(await visitor.open(PATH), 503, text("sign_in.unavailable"));
  });

  test("for a POST, which the route doesn't take", async () => {
    const { person, visitor } = await someone();

    const visit = await visitor.open(PATH, { method: "POST" });

    isPage(visit, 405, text("error.general"));
    expect(callsOf(person)).not.toContain(FILE);
  });
});

test("React Router's request for the data of the page is sent to the document, and gets no file", async () => {
  const { person, visitor } = await someone();
  const { status, body } = await visitor.open(
    `/statements/${STATEMENT}/file.data?on=2026-10-31`,
  );

  expect(status).toBe(202);
  expect(JSON.parse(body)).toEqual(
    expect.arrayContaining(["redirect", `${PATH}?on=2026-10-31`, "reload"]),
  );
  expect(callsOf(person)).not.toContain(IMPORT);
  expect(callsOf(person)).not.toContain(FILE);
});

test("somebody whose session has ended signs in, and comes back to the file", async () => {
  const { person, visitor } = await someone();
  api.for(person.subject).refuses(FILE, 401, "invalid_token");
  const visit = await visitor.open(PATH);

  expect(visit.status).toBe(302);
  expect(visit.headers.location).toBe(signInPath(PATH));
  hasFile(api, person, { ...PDF, bytes: Buffer.from("the file") });
  expect(await visitor.signIn(PATH)).toMatchObject({
    status: 200,
    body: "the file",
  });
});
