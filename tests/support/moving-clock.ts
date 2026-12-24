// A server whose clock a test moves, so that nothing waits for the end of a sign-in or of a token.

import type { Server } from "./server";
import type { StandInKeycloak } from "./stand-in-keycloak";

const ELEVEN_MINUTES = 11 * 60_000;

/** Longer than a sign-in and an access token last. */
const code = `
  const now = Date.now;
  let ahead = 0;
  Date.now = () => now() + ahead;
  process.on("SIGUSR2", () => {
    ahead += ${ELEVEN_MINUTES};
    process.stdout.write('{"event":"clock.moved"}\\n');
  });
`;

/** For Node.js, before the server's own arguments. */
export const MOVING_CLOCK = [
  `--import=data:text/javascript,${encodeURIComponent(code)}`,
];

const timesMoved = (server: Server) =>
  server.output().stdout.split("clock.moved").length - 1;

/**
 * Moves the clock of a server that was started with MOVING_CLOCK by eleven minutes, and returns once it has moved. That
 * of the stand-in moves with it if the server is to accept a token of it afterwards.
 */
export async function elevenMinutesLater(
  server: Server,
  keycloak?: Pick<StandInKeycloak, "movesClock">,
): Promise<void> {
  keycloak?.movesClock(ELEVEN_MINUTES);
  const before = timesMoved(server);
  server.signal("SIGUSR2");
  // Each turn lets the process's output come in.
  while (timesMoved(server) === before)
    await new Promise((resolve) => setImmediate(resolve));
}
