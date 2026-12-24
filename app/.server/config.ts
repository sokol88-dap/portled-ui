// The configuration, read once, when the build is loaded. A wrong value ends the process before anything listens.
// The message names the variable and the rule, and never the value: what stands there by mistake may be a secret.

import { isIP } from "node:net";

const LOG_LEVELS = ["debug", "info", "warn", "error"] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

export interface Config {
  /** Exactly what a browser sends as `Origin` and as `Host`. */
  publicUrl: { origin: string; host: string };
  listen: { host: string; port: number };
  logLevel: LogLevel;
}

type Environment = Readonly<Record<string, string | undefined>>;

export const config = readConfig(process.env);

export function readConfig(environment: Environment): Config {
  return {
    publicUrl: readPublicUrl(environment),
    listen: {
      host: readListenHost(environment),
      port: readListenPort(environment),
    },
    logLevel: readLogLevel(environment),
  };
}

/** An empty value counts as not given. */
function given(environment: Environment, name: string): string | undefined {
  const value = environment[name];
  return value === "" ? undefined : value;
}

function readPublicUrl(environment: Environment): Config["publicUrl"] {
  const name = "PORTLED_UI_PUBLIC_URL";
  const value = given(environment, name) ?? "http://127.0.0.1:3000";
  // `new URL` would throw an error that carries the value.
  const url = URL.parse(value);
  if (
    url?.protocol !== "http:" ||
    !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
    // Refuses a path, a query, a slash at the end, credentials and the default port in one comparison.
    url.origin !== value
  )
    throw new Error(
      `${name} has to be an http:// URL of localhost, 127.0.0.1 or [::1], as a browser writes an origin: without a path, a query, a slash at the end, credentials or the default port`,
    );
  return { origin: url.origin, host: url.host };
}

function readListenHost(environment: Environment): string {
  const name = "PORTLED_UI_LISTEN__HOST";
  const value = given(environment, name) ?? "127.0.0.1";
  if (isIP(value) === 0) throw new Error(`${name} has to be an IP address`);
  return value;
}

function readListenPort(environment: Environment): number {
  const name = "PORTLED_UI_LISTEN__PORT";
  const value = given(environment, name) ?? "3000";
  const port = Number(value);
  // The pattern first, because Number also takes " 3000", "3e3" and "0xbb8".
  if (!/^[0-9]+$/.test(value) || port < 1 || port > 65535)
    throw new Error(`${name} has to be a whole number from 1 to 65535`);
  return port;
}

function readLogLevel(environment: Environment): LogLevel {
  const name = "PORTLED_UI_LOG_LEVEL";
  const value = given(environment, name) ?? "info";
  const level = LOG_LEVELS.find((known) => known === value);
  if (level === undefined)
    throw new Error(`${name} has to be one of ${LOG_LEVELS.join(", ")}`);
  return level;
}
