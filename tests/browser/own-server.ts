// A server of a test's own, for the tests that restart one or move its clock.

import { type Server, startServer } from "../support/server";
import type { StandInApi } from "../support/stand-in-api";
import { StandInKeycloak } from "../support/stand-in-keycloak";
import { newPerson } from "../support/visitor";

/** It has its own Keycloak and one person, and the test can kill it and start it again at the same address. */
export async function ownServer(
  api: StandInApi,
  nodeArguments: readonly string[] = [],
) {
  const keycloak = await StandInKeycloak.start();
  const environment = {
    ...keycloak.environment(),
    PORTLED_UI_API_URL: api.url,
  };
  let server: Server = await startServer(environment, nodeArguments);
  keycloak.serves(server.publicUrl);
  const { port, publicUrl } = server;
  const person = newPerson(api);
  keycloak.signsIn(person);
  return {
    keycloak,
    person,
    publicUrl,
    now: () => server,
    async restarts() {
      server.signal("SIGKILL");
      await server.exited;
      return async () => {
        server = await startServer(
          { ...environment, PORTLED_UI_LISTEN__PORT: `${port}` },
          nodeArguments,
        );
      };
    },
    async stop() {
      await server.stop();
      await keycloak.stop();
    },
  };
}
