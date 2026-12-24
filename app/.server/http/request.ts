import { randomUUID } from "node:crypto";

import type { NextFunction, Request, Response } from "express";

import { log } from "../log";

/** What the gate keeps about a request, in `response.locals`. */
export interface GateLocals {
  requestId: string;
  nonce: string;
}

/** Gives the request an ID of our own, whatever the client sent, and logs it once it is over. */
export function identify(
  request: Request,
  response: Response<unknown, GateLocals>,
  next: NextFunction,
): void {
  const requestId = randomUUID();
  const start = performance.now();
  response.locals.requestId = requestId;
  // "close" comes after every answer, and also when the browser leaves without one.
  response.on("close", () => {
    log({
      event: "http.request",
      request_id: requestId,
      method: request.method,
      path: request.originalUrl.replace(/\?.*$/s, ""),
      status: response.headersSent ? response.statusCode : null,
      duration_ms: Math.round(performance.now() - start),
    });
  });
  next();
}
