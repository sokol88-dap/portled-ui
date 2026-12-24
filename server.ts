// The entry point, which Node.js runs as it is. It imports nothing from app/.server: that is in the build, and a second
// copy would have sessions of its own.

import express, { type Express } from "express";

const HOST = "127.0.0.1";
const PORT = 3000;

const development = process.argv.includes("--dev");
// React and Express read this variable, and without it they take the server for one in development, which shows stack
// traces. So the mode sets the variable, and never the other way round.
process.env.NODE_ENV = development ? "development" : "production";

const app = development ? await developmentApp() : await builtApp();
app.listen(PORT, HOST);

async function builtApp(): Promise<Express> {
  // A variable, because the compiler would look for a file that exists only after a build.
  const build = "./build/server/index.js";
  // What server/app.ts exports.
  const { app } = (await import(build)) as { app: Express };
  return app;
}

async function developmentApp(): Promise<Express> {
  const { createServer } = await import("vite");
  const vite = await createServer({ server: { middlewareMode: true } });
  const app = express();
  app.disable("x-powered-by");
  app.use(vite.middlewares);
  app.use(async (request, response, next) => {
    // Loaded for each request, so that a change counts at once. Vite keeps what hasn't changed.
    const source = await vite.ssrLoadModule("./server/app.ts");
    (source as { app: Express }).app(request, response, next);
  });
  return app;
}
