import { useSyncExternalStore } from "react";

const never = () => () => undefined;

/**
 * Whether the browser has taken the page over. It is false in the first rendering, which has to be the same on the
 * server and in the browser. Ask it before showing what only the browser knows.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
}
