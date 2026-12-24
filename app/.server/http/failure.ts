import type { NextFunction, Request, Response } from "express";

import { logError } from "../log";
import { putHeaders } from "./headers";
import type { GateLocals } from "./request";

/**
 * Answers for what the assets and React Router's adapter pass on. Express's own handler would replace our policy, and
 * print the error with its message.
 */
export function answerFailure(
  error: unknown,
  _request: Request,
  response: Response<unknown, GateLocals>,
  next: NextFunction,
): void {
  const status = statusOf(error);
  if (status === 500) logError(error, response.locals.requestId);
  if (response.headersSent) {
    next(error);
    return;
  }
  // What was meant for the answer that failed, such as a year in the cache.
  for (const name of response.getHeaderNames()) response.removeHeader(name);
  putHeaders(response);
  response.sendStatus(status);
}

/** The status of a request that was wrong, such as a missing asset or a bad range. Everything else is our fault. */
function statusOf(error: unknown): number {
  if (
    error instanceof Error &&
    "status" in error &&
    typeof error.status === "number" &&
    error.status >= 400 &&
    error.status < 500
  )
    return error.status;
  return 500;
}
