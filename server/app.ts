// What every request passes, in this order. Vite's SSR input, so the whole server is one bundle.

import type { RequestListener } from "node:http";
import { join } from "node:path";

import { createRequestHandler } from "@react-router/express";
import express, {
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import { RouterContextProvider, type ServerBuild } from "react-router";

import { checkHost, checkOrigin } from "../app/.server/http/checks";
import { answerFailure } from "../app/.server/http/failure";
import { setHeaders } from "../app/.server/http/headers";
import { type GateLocals, identify } from "../app/.server/http/request";
import { nonceContext, requestIdContext } from "../app/context";

// For server.ts, which has no copy of its own.
export { config } from "../app/.server/config";
export { logError } from "../app/.server/log";

/** In development Vite serves the assets, and is passed in so that its files are behind the gate too. */
export function createApp(vite?: RequestHandler): RequestListener {
  const app = express();
  app.disable("x-powered-by");

  app.use(identify);
  app.use(setHeaders);
  app.use(checkHost);
  app.use(checkOrigin);
  app
    .route("/health/ready")
    .get((_request, response) => {
      response.json({ status: "ready" });
    })
    .all((_request, response) => {
      response.set("Allow", "GET, HEAD").sendStatus(405);
    });
  if (vite) {
    app.use(vite);
  } else {
    // From build/server/, where this file ends up.
    const client = join(import.meta.dirname, "../client");
    app.use(
      "/assets",
      express.static(join(client, "assets"), {
        fallthrough: false,
        redirect: false,
        // Runs only for a file that was found. These have a hash in their name.
        setHeaders(response) {
          response.set("Cache-Control", "public, max-age=31536000, immutable");
        },
      }),
    );
    app.use(express.static(client, { redirect: false }));
  }
  app.use(
    createRequestHandler({
      // A cast, because the generated type says `undefined` where ServerBuild leaves a property out.
      build: () =>
        import("virtual:react-router/server-build") as Promise<ServerBuild>,
      getLoadContext(_request, response) {
        // Set by the gate.
        const { nonce, requestId } = response.locals as GateLocals;
        const context = new RouterContextProvider();
        context.set(nonceContext, nonce);
        context.set(requestIdContext, requestId);
        return context;
      },
    }),
  );
  app.use(answerFailure);

  return (incoming, outgoing) => {
    // Express makes them its own before it does anything else.
    const request = incoming as Request;
    const response = outgoing as Response<unknown, GateLocals>;
    app(request, response, (error?: unknown) => {
      if (error) {
        // The answer had begun. The browser must not take half of it for the whole.
        response.destroy();
        return;
      }
      // Express reads no path from this target, and stopped before the first function above.
      identify(request, response, () => {
        setHeaders(request, response, () => response.sendStatus(400));
      });
    });
  };
}
