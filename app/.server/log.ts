// The only way to write a log line: one JSON object on standard output. A field that `LogEvent` doesn't have can't be
// logged, so each new one is a change that a reviewer sees.

import { config, type LogLevel } from "./config";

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
      event: "error.unhandled";
      /** Missing for what ends the process, because no request is known then. */
      request_id?: string;
      /** The class. */
      error: string;
      stack: string[];
    };

const LEVEL_OF: Record<LogEvent["event"], LogLevel> = {
  "http.request": "info",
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
