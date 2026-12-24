// The entry point, which Node.js runs as it is. It imports nothing from app/.server: that is in the build, and a second
// copy would have sessions of its own.

import { createServer, type RequestListener } from "node:http";

import type { RequestHandler } from "express";

/** What server/app.ts exports. */
interface App {
  config: { listen: { host: string; port: number } };
  createApp: (vite?: RequestHandler) => RequestListener;
  logError: (error: unknown) => void;
}

/** How long a stop waits for requests that have begun, in milliseconds. */
const LONGEST_STOP = 10_000;

const development = process.argv.includes("--dev");
/** Where the build is. The specimen is a build of its own, which never ships. */
const directory = process.argv.includes("--specimen")
  ? "build-specimen"
  : "build";
// React and Express read this variable, and without it they take the server for one in development, which shows stack
// traces. So the mode sets the variable, and never the other way round.
process.env.NODE_ENV = development ? "development" : "production";

// Node.js would refuse a request without `Host` by itself, without our headers. The gate does it.
const server = createServer({ requireHostHeader: false });
const { app, listener } = development ? await fromSource() : await fromBuild();
let stopping = false;

const answer: RequestListener = (request, response) => {
  response.on("close", () => {
    // The browser keeps the connection for its next request, which would hold the stop for seconds.
    if (stopping) server.closeIdleConnections();
  });
  listener(request, response);
};
server.on("request", answer);
// Without this Node.js refuses an unknown `Expect` by itself too.
server.on("checkExpectation", answer);

process.on("SIGTERM", () => {
  // A second signal doesn't cut the requests off.
  if (stopping) return;
  stopping = true;
  server.close(() => process.exit());
  setTimeout(() => process.exit(), LONGEST_STOP);
});

server.listen(app.config.listen.port, app.config.listen.host, () => {
  // Node.js would print the error with its message, which may quote data. What fails before this is about the start, and
  // its message is what an operator needs.
  if (!development)
    process.on("uncaughtException", (error) => {
      app.logError(error);
      process.exit(1);
    });
});

async function fromBuild(): Promise<{ app: App; listener: RequestListener }> {
  // A variable, because the compiler would look for a file that exists only after a build.
  const build = `./${directory}/server/index.js`;
  const app = (await import(build)) as App;
  return { app, listener: app.createApp() };
}

// `npm run dev` passes --conditions=development. Vite takes React Router's development build, and without the condition
// Node.js would give its adapter the other one, which doesn't know our RouterContextProvider.
async function fromSource(): Promise<{ app: App; listener: RequestListener }> {
  const vite = await (
    await import("vite")
  ).createServer({
    // On our port, because the policy allows no other.
    server: { middlewareMode: true, ws: { server } },
  });
  const load = async () => (await vite.ssrLoadModule("./server/app.ts")) as App;
  return {
    app: await load(),
    listener(request, response) {
      // Loaded for each request, so that a change counts at once. Vite keeps what hasn't changed.
      load().then(
        ({ createApp }) => {
          createApp(vite.middlewares)(request, response);
        },
        () => {
          // Vite has printed the cause. The next request loads the corrected file.
          response.writeHead(500, { "Content-Type": "text/plain" });
          response.end("The server's code can't be loaded. See its output.");
        },
      );
    },
  };
}
