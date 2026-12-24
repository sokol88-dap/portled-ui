// What the gate knows about a request, for React Router's code. Without a default, so that a missing one is an error.

import { createContext } from "react-router";

export const nonceContext = createContext<string>();
export const requestIdContext = createContext<string>();
