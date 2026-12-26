// A server whose clock a test moves, so that nothing waits for the end of a sign-in or of a token.

import type { Server } from "./server";
import type { StandInKeycloak } from "./stand-in-keycloak";

/** Longer than a sign-in and an access token last. */
const ELEVEN_MINUTES = 11 * 60_000;

const codeOf = (ahead: number) => `
  const now = Date.now;
  let ahead = ${ahead};
  Date.now = () => now() + ahead;
  process.on("SIGUSR2", () => {
    ahead += ${ELEVEN_MINUTES};
    process.stdout.write('{"event":"clock.moved"}\\n');
  });
`;

/** For Node.js, before the server's own arguments. The clock can be ahead from the start, by so many milliseconds. */
export const movingClock = (ahead: number) => [
  `--import=data:text/javascript,${encodeURIComponent(codeOf(ahead))}`,
];
export const MOVING_CLOCK = movingClock(0);

/** How far ahead a clock is that shows five minutes to midnight in UTC, so that eleven minutes later it is the next day. */
export function untilMidnight(): number {
  const DAY = 24 * 60 * 60_000;
  return DAY - (Date.now() % DAY) - 5 * 60_000;
}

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
