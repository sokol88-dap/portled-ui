import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import { expect, test } from "vitest";

import { ask } from "../support/server";

test("ask reuses a keep-alive connection by default to avoid loopback TIME_WAIT churn", async () => {
  const ports: (number | undefined)[] = [];
  const server = createServer((request, response) => {
    ports.push(request.socket.remotePort);
    response.writeHead(200, { "content-type": "text/plain" });
    response.end("ok");
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address() as AddressInfo;
  const target = { port, publicUrl: `http://127.0.0.1:${port}` };

  try {
    for (let i = 0; i < 5; i++) {
      const answer = await ask(target, { path: "/health/ready" });
      expect(answer.status).toBe(200);
    }
    expect(ports).toHaveLength(5);
    expect(new Set(ports).size).toBe(1);

    const fresh = await ask(target, { path: "/health/ready", agent: false });
    expect(fresh.status).toBe(200);
    expect(ports).toHaveLength(6);
    expect(ports[5]).not.toBe(ports[0]);
  } finally {
    const closed = once(server, "close");
    server.close();
    server.closeAllConnections();
    await closed;
  }
});
