// `test` with a server and its two stand-ins for each worker. What a test opens is a path on that server.

import { test as base } from "@playwright/test";
import { monitorEventLoopDelay } from "node:perf_hooks";

import { type Server, startServer } from "../support/server";
import { StandInApi } from "../support/stand-in-api";
import {
  signingKeySetupMs,
  StandInKeycloak,
} from "../support/stand-in-keycloak";
import { newPerson, type Person } from "../support/visitor";
import { listen } from "./screen";

interface TestFixtures {
  /** Somebody new, whom Keycloak signs in without a page. So `open(page, "/")` signs in by itself. */
  person: Person;
  /** For every test: what the server asked the stand-ins wrongly fails it, and what it changed there is taken back. */
  checked: undefined;
}

interface WorkerFixtures {
  /** Whether the server runs the specimen's build, and not the one that ships: `test.use({ specimen: true })`. */
  specimen: boolean;
  api: StandInApi;
  keycloak: StandInKeycloak;
  server: Server;
}

export const test = base.extend<TestFixtures, WorkerFixtures>({
  specimen: [false, { option: true, scope: "worker" }],
  api: [
    // Playwright reads the names of the fixtures from the pattern, so an empty one has to be there.
    async ({}, provide) => {
      const api = await StandInApi.start();
      await provide(api);
      await api.stop();
    },
    { scope: "worker" },
  ],
  keycloak: [
    async ({}, provide) => {
      const keycloak = await StandInKeycloak.start();
      await provide(keycloak);
      await keycloak.stop();
    },
    { scope: "worker" },
  ],
  server: [
    async ({ specimen, api, keycloak }, provide) => {
      const server = await startServer(
        { ...keycloak.environment(), PORTLED_UI_API_URL: api.url },
        [],
        specimen ? ["--specimen"] : [],
      );
      keycloak.serves(server.publicUrl);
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
  person: async ({ api, keycloak }, provide) => {
    const person = newPerson(api);
    keycloak.signsIn(person);
    await provide(person);
  },
  checked: [
    async ({ api, keycloak }, provide, testInfo) => {
      const finish = keycloak.watchBackChannel();
      const loop = monitorEventLoopDelay({ resolution: 10 });
      loop.enable();
      await provide(undefined);
      loop.disable();
      const phases = finish();
      let checked = false;
      try {
        await keycloak.reset();
        keycloak.check();
        api.check();
        checked = true;
      } finally {
        if (
          !checked ||
          testInfo.status !== testInfo.expectedStatus ||
          process.env.PORTLED_TEST_AUTH_TIMINGS === "1"
        )
          await testInfo.attach("keycloak-timings", {
            contentType: "application/json",
            body: JSON.stringify({
              workerStartedAtMs: performance.timeOrigin,
              signingKeySetupMs,
              workerMaxDelayMs: loop.count > 0 ? loop.max / 1e6 : null,
              phases,
            }),
          });
      }
    },
    { auto: true },
  ],
});
