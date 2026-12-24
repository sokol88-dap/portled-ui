import type { NextFunction, Request, Response } from "express";

import { config } from "../config";

/** Refuses a request that isn't for the public URL. `X-Forwarded-*` is never read. */
export function checkHost(
  request: Request,
  response: Response,
  next: NextFunction,
): void {
  if (
    request.headers.host === config.publicUrl.host &&
    isPath(request.originalUrl)
  )
    next();
  else response.sendStatus(400);
}

/**
 * Whether the target is a path that can be decoded. An absolute one names a host too, which nothing has checked. One
 * that can't be decoded makes React Router print it.
 */
function isPath(target: string): boolean {
  if (!target.startsWith("/")) return false;
  try {
    decodeURIComponent(target.replace(/\?.*$/s, ""));
    return true;
  } catch {
    return false;
  }
}

/** Refuses a change that doesn't come from a page of ours. A missing `Origin` and `null` count as foreign. */
export function checkOrigin(
  request: Request,
  response: Response,
  next: NextFunction,
): void {
  if (
    request.method === "GET" ||
    request.method === "HEAD" ||
    request.headers.origin === config.publicUrl.origin
  )
    next();
  else response.sendStatus(403);
}
