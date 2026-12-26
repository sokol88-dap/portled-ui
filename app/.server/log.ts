// The only way to write a log line: one JSON object on standard output. A field that `LogEvent` doesn't have can't be
// logged, so each new one is a change that a reviewer sees.

import { config, type LogLevel } from "./config";

/** Why a request to portled-api has no whole answer that can be read. */
export type ApiFailure =
  /** None was made, so nothing was sent. */
  | "no_connection"
  | "connection_lost"
  /** The time in all was over. */
  | "time_limit"
  /** The browser gave up the request for which this was read. */
  | "cancelled"
  /** A success that isn't JSON, or that isn't the file as it was stored. */
  | "unreadable";

/** Why a session is gone. */
export type SessionEnd =
  | "signed_out"
  /** The same browser has signed in again. */
  | "replaced"
  /** Keycloak has refused a renewal. */
  | "refused"
  /** The API has. */
  | "not_accepted"
  /** Its last token has run out. */
  | "expired";

type LogEvent =
  | {
      event: "http.request";
      request_id: string;
      method: string;
      /** Without the query. */
      path: string;
      /** `null` if the browser left before an answer. */
      status: number | null;
      duration_ms: number;
    }
  | {
      event: "api.request";
      request_id: string;
      method: string;
      /** As the contract writes it, so without an ID. */
      route: string;
      /** `null` if no answer came. */
      status: number | null;
      failure: ApiFailure | null;
      duration_ms: number;
      /** The code of the API's refusal. */
      reason: string | null;
    }
  // None of these names the session: its ID is the value of a cookie.
  | { event: "session.started"; request_id: string }
  | {
      event: "session.renewed";
      /** The request that began it. Others may have waited for it. */
      request_id: string;
      /** `null` for new tokens, and otherwise why there are none. That Keycloak refused is the end of the session. */
      why: "unreachable" | "lost" | "rejected" | null;
    }
  | {
      event: "session.ended";
      /** Missing if the sweep found it. */
      request_id?: string;
      why: SessionEnd;
    }
  | {
      event: "error.unhandled";
      /** Missing for what ends the process, because no request is known then. */
      request_id?: string;
      /** The class. */
      error: string;
      stack: string[];
    };

const LEVEL_OF: Record<LogEvent["event"], LogLevel> = {
  "http.request": "info",
  "api.request": "info",
  "session.started": "info",
  "session.renewed": "info",
  "session.ended": "info",
  "error.unhandled": "error",
};
const RANK: Record<LogLevel, number> = { debug: 0, info: 1, warn: 2, error: 3 };

export function log(event: LogEvent): void {
  const level = LEVEL_OF[event.event];
  if (RANK[level] < RANK[config.logLevel]) return;
  const line = { time: new Date().toISOString(), level, ...event };
  process.stdout.write(`${JSON.stringify(line)}\n`);
}

/** Logs an error without its message, which may quote data. */
export function logError(error: unknown, requestId?: string): void {
  log({
    event: "error.unhandled",
    ...(requestId !== undefined && { request_id: requestId }),
    error: error instanceof Error ? error.constructor.name : typeof error,
    stack: error instanceof Error ? framesOf(error) : [],
  });
}

const PLACE = String.raw`(?:file:|node:|/|<anonymous>).*:\d+:\d+`;
const FUNCTION = String.raw`(?:async |new )*[\w$.#<>]+(?: \[as [\w$.#<>]+\])?`;
const FRAME = new RegExp(
  String.raw`^at (?:${FUNCTION} \(${PLACE}\)|(?:async )?${PLACE})$`,
);

/**
 * The stack without the message, which V8 writes in front of the frames. A message can have several lines, and one of
 * them can look like a frame. So the message is cut off first, and then only frames are kept, in case the message was
 * changed after V8 had written it down.
 */
function framesOf({ message, stack = "" }: Error): string[] {
  const start = stack.indexOf(message);
  const end = start === -1 ? 0 : start + message.length;
  return stack
    .slice(end)
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => FRAME.test(line));
}
