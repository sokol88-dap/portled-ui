// `test` with a server of its own for each worker. What a test opens is a path on it.

import { test as base } from "@playwright/test";

import { type Server, startServer } from "../support/server";
import { listen } from "./screen";

interface WorkerFixtures {
  /** Whether the server runs the specimen's build, and not the one that ships: `test.use({ specimen: true })`. */
  specimen: boolean;
  server: Server;
}

export const test = base.extend<object, WorkerFixtures>({
  specimen: [false, { option: true, scope: "worker" }],
  server: [
    async ({ specimen }, provide) => {
      const server = await startServer({}, [], specimen ? ["--specimen"] : []);
      await provide(server);
      await server.stop();
    },
    { scope: "worker" },
  ],
  baseURL: async ({ server }, provide) => {
    await provide(server.publicUrl);
  },
  page: async ({ page }, provide) => {
    listen(page);
    await provide(page);
  },
});
