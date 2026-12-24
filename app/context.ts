// What is known about a request, for React Router's code. Without a default, so that a missing one is an error.

import { createContext } from "react-router";

import type { Caller } from "./.server/api/caller";
import type { View } from "./view/view";

export const nonceContext = createContext<string>();
export const requestIdContext = createContext<string>();
/** Who asks. The middleware of app/routes/signed-in.tsx sets it, so only the routes under that layout have it. */
export const callerContext = createContext<Caller>();
/** The chosen date and currency. The same middleware reads them once, so that all loaders of a page have one today. */
export const viewContext = createContext<View>();
