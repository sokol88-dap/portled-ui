import { describe, expect, test } from "vitest";

import { readConfig } from "../../app/.server/config";

/** What has no default. */
const REQUIRED = {
  PORTLED_UI_API_URL: "http://portled-api:8000",
  PORTLED_UI_OIDC__ISSUER: "http://localhost:8080/realms/portled",
  PORTLED_UI_OIDC__CLIENT_SECRET: "made-up-secret",
};
const DEFAULTS = {
  publicUrl: { origin: "http://127.0.0.1:3000", host: "127.0.0.1:3000" },
  apiUrl: "http://portled-api:8000",
  oidc: {
    issuer: "http://localhost:8080/realms/portled",
    backchannelUrl: "http://localhost:8080",
    clientSecret: "made-up-secret",
  },
  listen: { host: "127.0.0.1", port: 3000 },
  logLevel: "info",
};

const VARIABLES = [
  "PORTLED_UI_PUBLIC_URL",
  "PORTLED_UI_LISTEN__HOST",
  "PORTLED_UI_LISTEN__PORT",
  "PORTLED_UI_LOG_LEVEL",
  // The default is the issuer's origin.
  "PORTLED_UI_OIDC__BACKCHANNEL_URL",
];

test("only what is required given means the defaults", () => {
  expect(readConfig(REQUIRED)).toEqual(DEFAULTS);
});

test.each(VARIABLES)("an empty %s counts as not given", (name) => {
  expect(readConfig({ ...REQUIRED, [name]: "" })).toEqual(DEFAULTS);
});

test.each([
  ["http://localhost:3000", "localhost:3000"],
  ["http://127.0.0.1:8080", "127.0.0.1:8080"],
  ["http://[::1]:3000", "[::1]:3000"],
  ["http://localhost", "localhost"],
])("takes the public URL %s", (origin, host) => {
  const { publicUrl } = readConfig({
    ...REQUIRED,
    PORTLED_UI_PUBLIC_URL: origin,
  });

  expect(publicUrl).toEqual({ origin, host });
});

test.each([
  "http://portled-api:8000",
  "http://portled_api",
  "http://localhost:8000",
  "http://127.0.0.1:18000",
  "http://[::1]:8000",
])("takes %s as the API's URL and as the back channel", (value) => {
  const { apiUrl, oidc } = readConfig({
    ...REQUIRED,
    PORTLED_UI_API_URL: value,
    PORTLED_UI_OIDC__BACKCHANNEL_URL: value,
  });

  expect(apiUrl).toBe(value);
  expect(oidc.backchannelUrl).toBe(value);
});

test.each([
  ["http://localhost:8080/realms/portled", "http://localhost:8080"],
  ["http://127.0.0.1/realms/portled", "http://127.0.0.1"],
  ["http://127.0.0.1:18080/portled", "http://127.0.0.1:18080"],
])("takes the issuer %s", (issuer, backchannelUrl) => {
  const { oidc } = readConfig({ ...REQUIRED, PORTLED_UI_OIDC__ISSUER: issuer });

  expect(oidc).toMatchObject({ issuer, backchannelUrl });
});

describe.each(Object.keys(REQUIRED))("%s", (name) => {
  test.each([undefined, ""])("given as %j stops the start", (value) => {
    expect(() => readConfig({ ...REQUIRED, [name]: value })).toThrow(
      new RegExp(`^${name} has to be `),
    );
  });
});

test.each(["0.0.0.0", "::"])("listens on the address %s", (host) => {
  expect(
    readConfig({ ...REQUIRED, PORTLED_UI_LISTEN__HOST: host }).listen,
  ).toEqual({
    host,
    port: 3000,
  });
});

test.each([
  ["1", 1],
  ["65535", 65535],
])("listens on the port %s", (value, port) => {
  expect(
    readConfig({ ...REQUIRED, PORTLED_UI_LISTEN__PORT: value }).listen,
  ).toEqual({
    host: "127.0.0.1",
    port,
  });
});

test.each(["debug", "info", "warn", "error"])("logs from %s on", (level) => {
  expect(
    readConfig({ ...REQUIRED, PORTLED_UI_LOG_LEVEL: level }).logLevel,
  ).toBe(level);
});

test.each([
  ["PORTLED_UI_PUBLIC_URL", "http://ledger.example:3000"],
  ["PORTLED_UI_PUBLIC_URL", "http://127.0.0.1.ledger.example"],
  ["PORTLED_UI_PUBLIC_URL", "http://127.0.0.2:3000"],
  ["PORTLED_UI_PUBLIC_URL", "https://localhost:3000"],
  ["PORTLED_UI_PUBLIC_URL", "http://localhost:3000/ledger"],
  ["PORTLED_UI_PUBLIC_URL", "http://localhost:3000/"],
  ["PORTLED_UI_PUBLIC_URL", "http://localhost:3000?on=today"],
  ["PORTLED_UI_PUBLIC_URL", "http://person:password@localhost:3000"],
  ["PORTLED_UI_PUBLIC_URL", "http://localhost:80"],
  ["PORTLED_UI_PUBLIC_URL", "localhost:3000"],
  ["PORTLED_UI_PUBLIC_URL", "not a URL"],
  ["PORTLED_UI_API_URL", "https://portled-api:8000"],
  ["PORTLED_UI_API_URL", "http://portled-api.example:8000"],
  ["PORTLED_UI_API_URL", "http://portled-api.:8000"],
  ["PORTLED_UI_API_URL", "http://192.168.1.10:8000"],
  ["PORTLED_UI_API_URL", "http://3232235786:8000"],
  ["PORTLED_UI_API_URL", "http://127.0.0.2:8000"],
  ["PORTLED_UI_API_URL", "http://[2001:db8::1]:8000"],
  ["PORTLED_UI_API_URL", "http://[::ffff:127.0.0.1]:8000"],
  ["PORTLED_UI_API_URL", "http://[::]:8000"],
  ["PORTLED_UI_API_URL", "http://portled-api:8000/"],
  ["PORTLED_UI_API_URL", "http://portled-api:8000/api/v1"],
  ["PORTLED_UI_API_URL", "http://portled-api:8000?on=today"],
  ["PORTLED_UI_API_URL", "http://person:password@portled-api:8000"],
  ["PORTLED_UI_API_URL", "http://portled-api:80"],
  ["PORTLED_UI_API_URL", "http://Portled-API:8000"],
  ["PORTLED_UI_API_URL", "portled-api:8000"],
  ["PORTLED_UI_OIDC__BACKCHANNEL_URL", "https://portled-api:8000"],
  ["PORTLED_UI_OIDC__BACKCHANNEL_URL", "http://portled-api.example:8000"],
  ["PORTLED_UI_OIDC__BACKCHANNEL_URL", "http://portled-api.:8000"],
  ["PORTLED_UI_OIDC__BACKCHANNEL_URL", "http://192.168.1.10:8000"],
  ["PORTLED_UI_OIDC__BACKCHANNEL_URL", "http://3232235786:8000"],
  ["PORTLED_UI_OIDC__BACKCHANNEL_URL", "http://127.0.0.2:8000"],
  ["PORTLED_UI_OIDC__BACKCHANNEL_URL", "http://[2001:db8::1]:8000"],
  ["PORTLED_UI_OIDC__BACKCHANNEL_URL", "http://[::ffff:127.0.0.1]:8000"],
  ["PORTLED_UI_OIDC__BACKCHANNEL_URL", "http://[::]:8000"],
  ["PORTLED_UI_OIDC__BACKCHANNEL_URL", "http://portled-api:8000/"],
  ["PORTLED_UI_OIDC__BACKCHANNEL_URL", "http://portled-api:8000/api/v1"],
  ["PORTLED_UI_OIDC__BACKCHANNEL_URL", "http://portled-api:8000?on=today"],
  [
    "PORTLED_UI_OIDC__BACKCHANNEL_URL",
    "http://person:password@portled-api:8000",
  ],
  ["PORTLED_UI_OIDC__BACKCHANNEL_URL", "http://portled-api:80"],
  ["PORTLED_UI_OIDC__BACKCHANNEL_URL", "http://Portled-API:8000"],
  ["PORTLED_UI_OIDC__BACKCHANNEL_URL", "portled-api:8000"],
  ["PORTLED_UI_OIDC__ISSUER", "https://localhost:8080/realms/portled"],
  // Chromium takes no IPv6 address in form-action, and would block the way to Keycloak at signing out.
  ["PORTLED_UI_OIDC__ISSUER", "http://[::1]:8080/realms/portled"],
  ["PORTLED_UI_OIDC__ISSUER", "http://keycloak.example/realms/portled"],
  ["PORTLED_UI_OIDC__ISSUER", "http://portled-keycloak:8080/realms/portled"],
  ["PORTLED_UI_OIDC__ISSUER", "http://127.0.0.2:8080/realms/portled"],
  ["PORTLED_UI_OIDC__ISSUER", "http://localhost:8080"],
  ["PORTLED_UI_OIDC__ISSUER", "http://localhost:8080/"],
  ["PORTLED_UI_OIDC__ISSUER", "http://localhost:8080/realms/portled/"],
  ["PORTLED_UI_OIDC__ISSUER", "http://localhost:8080/realms/portled?a=b"],
  ["PORTLED_UI_OIDC__ISSUER", "http://localhost:8080/realms/portled?"],
  ["PORTLED_UI_OIDC__ISSUER", "http://localhost:8080/realms/portled#a"],
  [
    "PORTLED_UI_OIDC__ISSUER",
    "http://person:password@localhost:8080/realms/portled",
  ],
  ["PORTLED_UI_OIDC__ISSUER", "http://localhost:80/realms/portled"],
  ["PORTLED_UI_OIDC__ISSUER", "http://LOCALHOST:8080/realms/portled"],
  ["PORTLED_UI_OIDC__ISSUER", "http://localhost:8080/realms/../portled"],
  [
    "PORTLED_UI_OIDC__ISSUER",
    "http://localhost:8080/realms/portled/.well-known/openid-configuration",
  ],
  ["PORTLED_UI_OIDC__ISSUER", "localhost:8080/realms/portled"],
  ["PORTLED_UI_LISTEN__HOST", "localhost"],
  ["PORTLED_UI_LISTEN__HOST", "127.0.0.256"],
  ["PORTLED_UI_LISTEN__HOST", "[::1]"],
  ["PORTLED_UI_LISTEN__PORT", "0000"],
  ["PORTLED_UI_LISTEN__PORT", "65536"],
  ["PORTLED_UI_LISTEN__PORT", "-3000"],
  ["PORTLED_UI_LISTEN__PORT", "3000.5"],
  ["PORTLED_UI_LISTEN__PORT", "3e3"],
  ["PORTLED_UI_LISTEN__PORT", "0xbb8"],
  ["PORTLED_UI_LISTEN__PORT", " 3000"],
  ["PORTLED_UI_LISTEN__PORT", "٣٠٠٠"],
  ["PORTLED_UI_LOG_LEVEL", "INFO"],
  ["PORTLED_UI_LOG_LEVEL", "verbose"],
])("%s=%s stops the start and isn't quoted", (name, value) => {
  const error = errorOf(() => readConfig({ ...REQUIRED, [name]: value }));

  expect(error.message).toMatch(new RegExp(`^${name} `));
  expect(error.stack).not.toContain(value);
  // Node.js prints these beside the stack.
  expect(error.cause).toBeUndefined();
  expect(Object.keys(error)).toEqual([]);
});

function errorOf(run: () => unknown): Error {
  try {
    run();
  } catch (error) {
    if (error instanceof Error) return error;
  }
  throw new Error("It threw no error");
}
