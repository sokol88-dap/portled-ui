// The cookies, as in docs/architecture.md, "Cookies". Those of signing in hold random values and nothing else.

import { randomBytes } from "node:crypto";

import { type Cookie, createCookie } from "react-router";

// They can't be `Secure` over plain HTTP: not every browser keeps such a cookie on loopback.
const OURS = { httpOnly: true, sameSite: "lax" } as const;

/** In seconds. */
export const SIGN_IN_LASTS = 600;
const A_YEAR = 365 * 24 * 60 * 60;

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

/** `hidden` while amounts are hidden. It says nothing about the person, and outlives the session. */
export const amountsCookie = createCookie("portled_ui_amounts", {
  ...OURS,
  path: "/",
  maxAge: A_YEAR,
});

export async function amountsAreHidden(request: Request): Promise<boolean> {
  const value: unknown = await amountsCookie.parse(
    request.headers.get("Cookie"),
  );
  return value === "hidden";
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
