// What signing out does to typed text that isn't saved (docs/architecture.md, "Ending").

import { useEffect } from "react";

import { now } from "../dates/timestamp";

/** Every draft in `sessionStorage` has a key that begins with it. */
export const DRAFT_PREFIX = "portled-ui:draft:";
/** The key in `localStorage` of the time of the last signing out. A draft that is older must not come back. */
export const SIGNED_OUT_AT = "portled-ui:signed-out-at";

/**
 * One for each page, which both sends and listens, because a channel doesn't hear itself. With a second one this page
 * would hear its own message, and leave before its form is sent.
 */
let channel: BroadcastChannel | undefined;
function signingOut(): BroadcastChannel {
  channel ??= new BroadcastChannel("portled-ui:signing-out");
  return channel;
}

/** Removes the drafts of this tab. */
export function removeDrafts(): void {
  for (const key of Object.keys(sessionStorage))
    if (key.startsWith(DRAFT_PREFIX)) sessionStorage.removeItem(key);
}

/** Before the request to sign out leaves: removes the drafts here, and has the other tabs remove theirs. */
export function endDrafts(): void {
  removeDrafts();
  // No message reaches a closed tab, and the browser can bring one back with its drafts.
  localStorage.setItem(SIGNED_OUT_AT, now());
  signingOut().postMessage(null);
}

/**
 * Removes the drafts of this tab once somebody signs out in another one. For every page, because a tab can hold a draft
 * while it shows a page that needs nobody, such as one that isn't there.
 */
export function endDraftsWithOthers(): void {
  signingOut().addEventListener("message", removeDrafts);
}

/** Leaves a page about a person once they sign out in another tab. The drafts go without it. */
export function useSigningOutElsewhere(): void {
  useEffect(() => {
    const leave = () => {
      // The back button mustn't lead to the page that was here.
      location.replace("/signed-out");
    };
    const channel = signingOut();
    channel.addEventListener("message", leave);
    return () => {
      channel.removeEventListener("message", leave);
    };
  }, []);
}
