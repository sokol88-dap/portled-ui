// The cookies of signing in, as in docs/architecture.md, "Cookies". They hold random values and nothing else.

import { randomBytes } from "node:crypto";

import { type Cookie, createCookie } from "react-router";

// They can't be `Secure` over plain HTTP: not every browser keeps such a cookie on loopback.
const OURS = { httpOnly: true, sameSite: "lax" } as const;

/** In seconds. */
export const SIGN_IN_LASTS = 600;

export const sessionCookie = createCookie("portled_ui_session", {
  ...OURS,
  path: "/",
});
/**
 * Ties one sign-in to the browser that began it. Its name ends in the random part of the state, because two tabs can
 * begin at the same moment, and under one name the later cookie would replace the other.
 */
export function signInCookie(state: string): Cookie {
  return createCookie(`portled_ui_signin_${state.split(".").at(-1) ?? ""}`, {
    ...OURS,
    path: "/auth/callback",
    maxAge: SIGN_IN_LASTS,
  });
}

/** 256 bits that nobody can guess, as 43 letters. */
export function randomValue(): string {
  return randomBytes(32).toString("base64url");
}

/** The value, or `null` for whatever we wouldn't have written: the browser may send anything. */
export async function readCookie(
  cookie: Cookie,
  request: Request,
): Promise<string | null> {
  const value: unknown = await cookie.parse(request.headers.get("Cookie"));
  return typeof value === "string" && /^[\w-]{43}$/.test(value) ? value : null;
}
