import { IncomingMessage, ServerResponse } from "node:http";
import { Socket } from "node:net";

import type { Request, Response } from "express";
import { afterEach, expect, test, vi } from "vitest";

import { answerFailure } from "../../app/.server/http/failure";
import type { GateLocals } from "../../app/.server/http/request";

afterEach(() => {
  vi.restoreAllMocks();
});

test("an answer that has begun is left alone, and the error is passed on", () => {
  const write = vi.spyOn(process.stdout, "write").mockReturnValue(true);
  const incoming = new IncomingMessage(new Socket());
  const outgoing = Object.assign(new ServerResponse(incoming), {
    locals: { requestId: "1", nonce: "bm9uY2U=" },
  });
  outgoing.setHeader("Cache-Control", "public");
  outgoing.writeHead(200);
  const headers = outgoing.getHeaders();
  const end = vi.spyOn(outgoing, "end");
  const send = vi.spyOn(outgoing, "write");
  const next = vi.fn();
  const error = new Error("Paid 1234.56 GEL");

  // What Express adds to both, as far as the gate needs it.
  answerFailure(
    error,
    incoming as Request,
    outgoing as unknown as Response<unknown, GateLocals>,
    next,
  );

  expect(next).toHaveBeenCalledExactlyOnceWith(error);
  expect(outgoing.getHeaders()).toEqual(headers);
  expect(send).not.toHaveBeenCalled();
  expect(end).not.toHaveBeenCalled();
  expect(write).toHaveBeenCalledOnce();
  expect(write.mock.calls[0]?.[0]).not.toContain("1234.56");
});
