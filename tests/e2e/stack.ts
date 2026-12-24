// Where scripts/e2e has started the system, and what it wrote down. Nothing here reads the environment of the shell, so
// no test can reach another stack.

import { readFileSync } from "node:fs";
import { join } from "node:path";

export const UI_URL = "http://127.0.0.1:13000";
export const API_URL = "http://127.0.0.1:18000";
export const KEYCLOAK_URL = "http://localhost:18080";
export const REALM = "portled";

/** Of Keycloak's temporary administrator, who is there as long as nobody replaces them. */
export function administratorsPassword(): string {
  const file = join(import.meta.dirname, "../../.e2e/portled-api.env");
  const [, password] =
    /^KEYCLOAK_ADMIN_PASSWORD=(.+)$/m.exec(readFileSync(file, "utf8")) ?? [];
  if (password === undefined)
    throw new Error("There is no stack. Run scripts/e2e up first.");
  return password;
}
