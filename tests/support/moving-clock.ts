// A server whose clock a test moves, so that nothing waits for the end of a sign-in or of a token.

import type { Server } from "./server";

const MINUTES = 11;

/** Longer than a sign-in and an access token last. */
const code = `
  const now = Date.now;
  let ahead = 0;
  Date.now = () => now() + ahead;
  process.on("SIGUSR2", () => {
    ahead += ${MINUTES} * 60_000;
    process.stdout.write('{"event":"clock.moved"}\\n');
  });
`;

/** For Node.js, before the server's own arguments. */
export const MOVING_CLOCK = [
  `--import=data:text/javascript,${encodeURIComponent(code)}`,
];

const timesMoved = (server: Server) =>
  server.output().stdout.split("clock.moved").length - 1;

/** Moves the clock of a server that was started with MOVING_CLOCK by eleven minutes, and returns once it has moved. */
export async function elevenMinutesLater(server: Server): Promise<void> {
  const before = timesMoved(server);
  server.signal("SIGUSR2");
  // Each turn lets the process's output come in.
  while (timesMoved(server) === before)
    await new Promise((resolve) => setImmediate(resolve));
}
