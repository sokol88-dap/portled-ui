// Where a sign-in leads. The address comes from outside, and nobody may use it to send a person to another site.

import { config } from "../config";

/** The path that a browser would open for this one, or `/` if that isn't a path of this site. */
export function safeReturnTo(value: string | null): string {
  if (value === null || !isPath(value)) return "/";
  const url = URL.parse(value, config.publicUrl.origin);
  if (url?.origin !== config.publicUrl.origin) return "/";
  // `/.//elsewhere.example` is a path of this site, and what it resolves to would be another site.
  const path = url.pathname + url.search;
  return isPath(path) ? path : "/";
}

/** Two slashes, or a slash and a backslash, begin the name of a host. */
function isPath(value: string): boolean {
  return /^\/(?![/\\])/.test(value);
}

export function signInPath(returnTo: string): string {
  return `/auth/sign-in?${new URLSearchParams({ return_to: returnTo })}`;
}
