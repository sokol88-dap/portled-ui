import type { Positions } from "../../contract/api";
import type { CallerApi } from "./client";

/** What is held at the end of the day, at each account and on its way between two. */
export function positions(
  api: CallerApi,
  as_of: Positions["as_of"],
  signal: AbortSignal,
): Promise<Positions> {
  return api.read("GET /positions", { query: { as_of }, signal });
}
