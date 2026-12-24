// What every request passes, in this order. Vite's SSR input, so the whole server is one bundle.

import { join } from "node:path";

import { createRequestHandler } from "@react-router/express";
import express from "express";
import type { ServerBuild } from "react-router";

export const app = express();
app.disable("x-powered-by");

// In development Vite serves them.
if (import.meta.env.PROD) {
  // From build/server/, where this file ends up.
  const client = join(import.meta.dirname, "../client");
  // These have a hash in their name.
  app.use(
    "/assets",
    express.static(join(client, "assets"), { immutable: true, maxAge: "1y" }),
  );
  app.use(express.static(client));
}

app.use(
  createRequestHandler({
    // A cast, because the generated type says `undefined` where ServerBuild leaves a property out.
    build: () =>
      import("virtual:react-router/server-build") as Promise<ServerBuild>,
  }),
);
