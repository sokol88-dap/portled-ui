import { config } from "../config";
import { ApiClient, type CallerApi, type TokenSource } from "./client";

/** What a loader or an action knows of the person who asks. Nothing on it gives a token. */
export interface Caller {
  /** For the functions of this directory, such as `me(api)`. */
  api: CallerApi;
  person: {
    /** The ID in portled-api. */
    id: string;
    /** From Keycloak's profile, where it can be missing. */
    name: string | null;
  };
}

/** One for everyone, because it holds the connections. */
const client = new ApiClient(config.apiUrl);

/** The calls of one session, in one request. */
export function callerApi(
  session: { tokensFor(requestId: string): TokenSource },
  requestId: string,
): CallerApi {
  return client.for({ tokens: session.tokensFor(requestId), requestId });
}
