import { randomBytes } from "node:crypto";

import type { NextFunction, Request, Response } from "express";

import { config } from "../config";
import type { GateLocals } from "./request";

/** Makes the nonce of this response and sets every header, before anything can refuse the request. */
export function setHeaders(
  _request: Request,
  response: Response<unknown, GateLocals>,
  next: NextFunction,
): void {
  response.locals.nonce = randomBytes(16).toString("base64");
  putHeaders(response);
  next();
}

/** The table "Response headers" in docs/architecture.md, with the nonce that the response has. */
export function putHeaders(response: Response<unknown, GateLocals>): void {
  response.set({
    "Content-Security-Policy": contentSecurityPolicy(response.locals.nonce),
    // Not no-referrer: with it a browser sends `Origin: null` with every form, and the gate refuses that.
    "Referrer-Policy": "same-origin",
    "X-Content-Type-Options": "nosniff",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Cache-Control": "no-store",
  });
}

export function contentSecurityPolicy(nonce: string): string {
  const directives: Record<string, string> = {
    "default-src": "'none'",
    "script-src": `'self' 'nonce-${nonce}'`,
    "style-src": "'self'",
    "img-src": "'self'",
    "font-src": "'self'",
    "connect-src": "'self'",
    "worker-src": "'self'",
    // Signing out is a form that is redirected to Keycloak, and Chromium applies the directive to that too.
    "form-action": `'self' ${new URL(config.oidc.issuer).origin}`,
    "frame-ancestors": "'none'",
    "base-uri": "'none'",
  };
  // Vite writes `false` here when it builds, and the bundler drops the block. So the looser policy isn't in the build.
  if (import.meta.env.DEV) {
    // Vite puts styles into the page by script, and tells it about changes over a WebSocket.
    directives["style-src"] = "'self' 'unsafe-inline'";
    directives["connect-src"] = `'self' ws://${config.publicUrl.host}`;
  }
  return Object.entries(directives)
    .map(([name, sources]) => `${name} ${sources}`)
    .join("; ");
}
