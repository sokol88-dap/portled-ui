import { expect, test } from "vitest";

import { behind } from "../../app/.server/identity/keycloak";

const PATH = "/realms/portled/protocol/openid-connect/revoke?a=b";

const mapped = (address: string, issuer: string, backchannel: string) =>
  behind(address, new URL(issuer), new URL(backchannel)).href;

test.each([
  ["http://localhost:8080", "http://portled-keycloak:8080"],
  ["http://localhost:8080", "http://127.0.0.1:18080"],
  ["http://localhost:8080", "http://[::1]:18080"],
  // The default port isn't written, so it is there only as the lack of one.
  ["http://localhost:8080", "http://portled-keycloak"],
  ["http://localhost", "http://portled-keycloak:8080"],
  ["http://localhost", "http://portled-keycloak"],
  ["http://localhost:8080", "http://localhost:8080"],
])("what the issuer at %s serves is asked at %s", (issuer, backchannel) => {
  expect(mapped(issuer + PATH, issuer, backchannel)).toBe(backchannel + PATH);
});

test.each([
  "http://portled-keycloak/realms/portled",
  "http://localhost/realms/portled",
  "http://localhost:8081/realms/portled",
])("%s is another address, and stays as it is", (address) => {
  expect(
    mapped(address, "http://localhost:8080", "http://127.0.0.1:18080"),
  ).toBe(address);
});
