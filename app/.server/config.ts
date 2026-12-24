// The configuration, read once, when the build is loaded. A wrong value ends the process before anything listens.
// The message names the variable and the rule, and never the value: what stands there by mistake may be a secret.

import { isIP } from "node:net";

const LOG_LEVELS = ["debug", "info", "warn", "error"] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

const LOOPBACK = ["localhost", "127.0.0.1", "[::1]"];
/** What `readOrigin` asks for, in the words of an error. */
const AS_AN_ORIGIN =
  "as a browser writes an origin: without a path, a query, a slash at the end, credentials or the default port";

export interface Config {
  /** Exactly what a browser sends as `Origin` and as `Host`. */
  publicUrl: { origin: string; host: string };
  /** The origin of portled-api, without /api/v1. */
  apiUrl: string;
  oidc: {
    /** What every token names. The browser goes there. */
    issuer: string;
    /** The origin at which this server reaches the same Keycloak. */
    backchannelUrl: string;
    clientSecret: string;
  };
  listen: { host: string; port: number };
  logLevel: LogLevel;
}

type Environment = Readonly<Record<string, string | undefined>>;

export const config = readConfig(process.env);

export function readConfig(environment: Environment): Config {
  return {
    publicUrl: readPublicUrl(environment),
    apiUrl: readNeighbour(environment, "PORTLED_UI_API_URL", "portled-api"),
    oidc: readOidc(environment),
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
  const url = readOrigin(value);
  if (url === undefined || !LOOPBACK.includes(url.hostname))
    throw new Error(
      `${name} has to be an http:// URL of localhost, 127.0.0.1 or [::1], ${AS_AN_ORIGIN}`,
    );
  return { origin: url.origin, host: url.host };
}

/** Tokens go there without TLS, so it has to be this machine or a name that only a Docker network knows. */
function readNeighbour(
  environment: Environment,
  name: string,
  example: string,
  fallback = "",
): string {
  const url = readOrigin(given(environment, name) ?? fallback);
  if (
    url === undefined ||
    // An IPv6 address has no dot either.
    (!LOOPBACK.includes(url.hostname) && /[.[]/.test(url.hostname))
  )
    throw new Error(
      `${name} has to be an http:// URL of localhost, 127.0.0.1, [::1] or a name without a dot, such as ${example}, ${AS_AN_ORIGIN}`,
    );
  return url.origin;
}

function readOidc(environment: Environment): Config["oidc"] {
  const issuer = readIssuer(environment);
  const name = "PORTLED_UI_OIDC__CLIENT_SECRET";
  const clientSecret = given(environment, name);
  if (clientSecret === undefined)
    throw new Error(
      `${name} has to be the secret that Keycloak made for the client portled-ui`,
    );
  return {
    issuer: issuer.href,
    backchannelUrl: readNeighbour(
      environment,
      "PORTLED_UI_OIDC__BACKCHANNEL_URL",
      "portled-keycloak",
      issuer.origin,
    ),
    clientSecret,
  };
}

/**
 * The browser goes there over plain HTTP, so it has to be this machine. Not as [::1]: the origin stands in form-action,
 * where Chromium takes no IPv6 address, and it would block the way to Keycloak at signing out.
 */
function readIssuer(environment: Environment): URL {
  const name = "PORTLED_UI_OIDC__ISSUER";
  const value = given(environment, name) ?? "";
  const url = URL.parse(value);
  if (
    url?.protocol !== "http:" ||
    !["localhost", "127.0.0.1"].includes(url.hostname) ||
    // One comparison refuses a query, a fragment, credentials, the default port and what a browser writes otherwise.
    url.origin + url.pathname !== value ||
    // Without a path it ends with one too.
    value.endsWith("/") ||
    // With it openid-client wouldn't compare the issuer that Keycloak names.
    value.includes("/.well-known/")
  )
    throw new Error(
      `${name} has to be the http:// URL of a realm on localhost or 127.0.0.1, as Keycloak writes its issuer: with a path, and without a query, a slash at the end, credentials, the default port or /.well-known/`,
    );
  return url;
}

/** Undefined for what isn't an http:// URL in exactly the form of an origin. */
function readOrigin(value: string): URL | undefined {
  // `new URL` would throw an error that carries the value.
  const url = URL.parse(value);
  // One comparison refuses a path, a query, a slash at the end, credentials and the default port.
  return url?.protocol === "http:" && url.origin === value ? url : undefined;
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
