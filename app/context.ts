// What is known about a request, for React Router's code. Without a default, so that a missing one is an error.

import { createContext } from "react-router";

import type { Caller } from "./.server/api/caller";

export const nonceContext = createContext<string>();
export const requestIdContext = createContext<string>();
/** Who asks. The middleware of app/routes/signed-in.tsx sets it, so only the routes under that layout have it. */
export const callerContext = createContext<Caller>();
