import type { Me } from "../../contract/api";
import type { CallerApi } from "./client";

/** Who the person is in portled-api, which makes them a local user on the first visit. */
export function me(api: CallerApi, signal?: AbortSignal): Promise<Me> {
  return api.read("GET /auth/me", { signal });
}
