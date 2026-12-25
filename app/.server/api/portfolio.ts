import type { Calls, PortfolioSummary } from "../../contract/api";
import type { CallerApi } from "./client";

/** What everything is worth at the end of a day: the totals, and what they are made of as far as it is asked for. */
export function portfolioSummary(
  api: CallerApi,
  query: Calls["GET /portfolio/summary"]["query"],
  signal: AbortSignal,
): Promise<PortfolioSummary> {
  return api.read("GET /portfolio/summary", { query, signal });
}
