import type {
  Calls,
  PortfolioSummary,
  Positions,
  Quote,
  QuoteRequest,
} from "../../contract/api";
import type { CallerApi } from "./client";

/** What everything is worth at the end of a day: the totals, and what they are made of as far as it is asked for. */
export function portfolioSummary(
  api: CallerApi,
  query: Calls["GET /portfolio/summary"]["query"],
  signal: AbortSignal,
): Promise<PortfolioSummary> {
  return api.read("GET /portfolio/summary", { query, signal });
}

/** What is held where at the end of a day, without values. */
export function positions(
  api: CallerApi,
  query: Calls["GET /positions"]["query"],
  signal: AbortSignal,
): Promise<Positions> {
  return api.read("GET /positions", { query, signal });
}

/** The rates and prices that were recorded, as far as they match. A summary says which of them are in use. */
export function quotes(
  api: CallerApi,
  query: Calls["GET /quotes"]["query"],
  signal: AbortSignal,
): Promise<Quote[]> {
  return api.read("GET /quotes", { query, signal });
}

/** Sent again it is recorded again: the call takes no `Idempotency-Key`. */
export function recordQuote(
  api: CallerApi,
  body: QuoteRequest,
): Promise<Quote> {
  return api.change("POST /quotes", { body });
}
