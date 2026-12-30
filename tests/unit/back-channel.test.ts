import { once } from "node:events";
import { createServer } from "node:http";
import { type AddressInfo, createConnection, Socket } from "node:net";

import { expect, test } from "vitest";

import {
  behind,
  NoAnswer,
  sendBackChannel,
} from "../../app/.server/identity/keycloak";

const PATH = "/realms/portled/protocol/openid-connect/revoke?a=b";

const mapped = (address: string, issuer: string, backchannel: string) =>
  behind(address, new URL(issuer), new URL(backchannel)).href;

test.each([
  ["http://localhost:8080", "http://portled-keycloak:8080"],
  ["http://localhost:8080", "http://127.0.0.1:18080"],
  ["http://localhost:8080", "http://[::1]:18080"],
  // The default port isn't written, so it is there only as the lack of one.
  ["http://localhost:8080", "http://portled-keycloak"],
  ["http://localhost", "http://portled-keycloak:8080"],
  ["http://localhost", "http://portled-keycloak"],
  ["http://localhost:8080", "http://localhost:8080"],
])("what the issuer at %s serves is asked at %s", (issuer, backchannel) => {
  expect(mapped(issuer + PATH, issuer, backchannel)).toBe(backchannel + PATH);
});

test.each([
  "http://portled-keycloak/realms/portled",
  "http://localhost/realms/portled",
  "http://localhost:8081/realms/portled",
])("%s is another address, and stays as it is", (address) => {
  expect(
    mapped(address, "http://localhost:8080", "http://127.0.0.1:18080"),
  ).toBe(address);
});

test("retries a stalled pre-connect socket on the back channel within the overall signal", async () => {
  let received = 0;
  const server = createServer((_request, response) => {
    received++;
    response.writeHead(200, { "content-type": "application/json" });
    response.end('{"ok":true}');
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address() as AddressInfo;
  const target = new URL(`http://127.0.0.1:${port}/token`);

  let attempts = 0;
  try {
    const response = await sendBackChannel(
      target.href,
      target,
      {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "authorization_code" }),
        redirect: "manual",
        signal: AbortSignal.timeout(300),
      },
      {
        connectAttemptMs: 50,
        createConnection: (options) => {
          attempts++;
          if (attempts === 1) {
            // Simulates a dropped loopback SYN: socket stays connecting and never emits "connect".
            const stalled = new Socket();
            Object.defineProperty(stalled, "connecting", { value: true });
            return stalled;
          }
          return createConnection({
            host: options.host ?? "127.0.0.1",
            port: Number(options.port),
          });
        },
      },
    );
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('{"ok":true}');
    expect(attempts).toBe(2);
    expect(received).toBe(1);
  } finally {
    const closed = once(server, "close");
    server.close();
    server.closeAllConnections();
    await closed;
  }
});

test("does not retry once a back-channel socket has connected and the server hangs", async () => {
  let received = 0;
  const server = createServer(() => {
    received++;
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address() as AddressInfo;
  const target = new URL(`http://127.0.0.1:${port}/token`);

  try {
    await expect(
      sendBackChannel(
        target.href,
        target,
        {
          method: "POST",
          headers: {},
          body: new URLSearchParams({ grant_type: "refresh_token" }),
          redirect: "manual",
          signal: AbortSignal.timeout(200),
        },
        { connectAttemptMs: 50 },
      ),
    ).rejects.toMatchObject({ name: "Error", sent: true } satisfies Partial<
      InstanceType<typeof NoAnswer>
    >);
    expect(received).toBe(1);
  } finally {
    const closed = once(server, "close");
    server.close();
    server.closeAllConnections();
    await closed;
  }
});

test("does not retry when the back-channel port refuses connections", async () => {
  const probe = createServer();
  probe.listen(0, "127.0.0.1");
  await once(probe, "listening");
  const { port } = probe.address() as AddressInfo;
  const closed = once(probe, "close");
  probe.close();
  await closed;

  const target = new URL(`http://127.0.0.1:${port}/token`);
  let attempts = 0;
  await expect(
    sendBackChannel(
      target.href,
      target,
      {
        method: "GET",
        headers: {},
        body: undefined,
        redirect: "manual",
        signal: AbortSignal.timeout(500),
      },
      {
        connectAttemptMs: 50,
        createConnection: (options) => {
          attempts++;
          return createConnection({
            host: options.host ?? "127.0.0.1",
            port: Number(options.port),
          });
        },
      },
    ),
  ).rejects.toMatchObject({ sent: false });
  expect(attempts).toBe(1);
});

test("treats a synchronously destroyed socket as not sent and does not retry", async () => {
  const target = new URL("http://127.0.0.1:1/token");
  let attempts = 0;
  await expect(
    sendBackChannel(
      target.href,
      target,
      {
        method: "POST",
        headers: {},
        body: new URLSearchParams({ grant_type: "refresh_token" }),
        redirect: "manual",
        signal: AbortSignal.timeout(500),
      },
      {
        connectAttemptMs: 50,
        createConnection: () => {
          attempts++;
          const failed = new Socket();
          failed.destroy(
            Object.assign(new Error("connect EADDRNOTAVAIL"), {
              code: "EADDRNOTAVAIL",
            }),
          );
          return failed;
        },
      },
    ),
  ).rejects.toMatchObject({ sent: false });
  expect(attempts).toBe(1);
});
