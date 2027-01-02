// What was typed and isn't saved yet: kept in the tab's `sessionStorage`, and removed when somebody signs out
// (docs/architecture.md, "Forms" and "Ending").

import { useEffect, useState, useSyncExternalStore } from "react";
import { isRouteErrorResponse } from "react-router";

import { now } from "../dates/timestamp";
import { ASSET_REGISTRATION, queryOf, USE_ASSET } from "../view/view";
import { isKey, newKey } from "./key";
import {
  type FieldView,
  inFields,
  readValues,
  readVersions,
  type Values,
  type Version,
} from "./values";

/** Every draft in `sessionStorage` has a key that begins with it. */
export const DRAFT_PREFIX = "portled-ui:draft:";
/**
 * The key in `localStorage` of the time of the last signing out. A draft that is older must not come back, and neither
 * must one that has no such time beside it: signing out takes the time away if it can't write its own.
 */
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

/** How often this page has heard that somebody signs out. A form that was open before that writes nothing any more. */
let endings = 0;

/**
 * Which form an address is: the path and the query without `on`, `in` and `return_to`, which say where a person looks
 * from, and without the one-time asset selection or its registration token.
 */
export function formAddress({
  pathname,
  search,
}: {
  pathname: string;
  search: string;
}): string {
  const query = new URLSearchParams(search);
  for (const name of ["on", "in", "return_to", ASSET_REGISTRATION, USE_ASSET])
    query.delete(name);
  return pathname + queryOf(query);
}

/** A browser can block its storage, or have no room left. Whatever is tried here may fail without stopping anything else. */
function succeeds(attempt: () => void): boolean {
  try {
    attempt();
    return true;
  } catch {
    return false;
  }
}

/** The same for what is read: `null` if it fails. */
function tried<T>(read: () => T): T | null {
  try {
    return read();
  } catch {
    return null;
  }
}

const keysOfDrafts = () =>
  (tried(() => Object.keys(sessionStorage)) ?? []).filter((key) =>
    key.startsWith(DRAFT_PREFIX),
  );

const remove = (key: string) =>
  succeeds(() => {
    sessionStorage.removeItem(key);
  });

/** Removes the drafts of this tab. */
export function removeDrafts(): void {
  keysOfDrafts().forEach(remove);
}

/** Before the request to sign out leaves: removes the drafts here, and has the other tabs remove theirs. */
export function endDrafts(): void {
  endings++;
  succeeds(() => {
    signingOut().postMessage(null);
  });
  removeDrafts();
  // No message reaches a closed tab, and the browser can bring one back with its drafts.
  const isNoted = succeeds(() => {
    localStorage.setItem(SIGNED_OUT_AT, now());
  });
  // The old time would let them count. To take it away needs no room.
  if (!isNoted)
    succeeds(() => {
      localStorage.removeItem(SIGNED_OUT_AT);
    });
}

/**
 * Removes the drafts of this tab once somebody signs out in another one. For every page, because a tab can hold a draft
 * while it shows a page that needs nobody, such as one that isn't there.
 */
export function endDraftsWithOthers(): void {
  signingOut().addEventListener("message", () => {
    endings++;
    removeDrafts();
  });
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

export interface Draft {
  values: Values;
  /** Whether this opening found what was typed before. */
  restored: boolean;
  /** Whether the browser's storage holds what is in the fields. */
  kept: boolean;
  /** The Idempotency-Key of this opened form, or `null` for a form whose change takes none. */
  key: string | null;
  /** The versions that were sent and that no definite answer has come for. */
  marked: readonly Version[];
  /** The versions that were saved, on a page with several requests. A form ends with its save, and has none. */
  saved: readonly Version[];
  /** Whether somebody has signed out since the form was opened. It asks each time, because no rendering follows that. */
  hasEnded(): boolean;
  /** Replaces the whole record at once and reports whether it was stored. */
  change(next: Values, options?: { requireStorage?: boolean }): boolean;
  /**
   * Writes a marked version, synchronously: of the values, or of `sent` if a request has other ones, as that of one row
   * does. Only with a `Version` may anything be sent.
   */
  mark(sent?: Values): Version | "signed_out" | "not_kept";
  /** Only for the version that an answer is about. */
  unmark(id: string): void;
  /** In one write: the version is saved, and the marks that it replaces are gone. */
  save(version: Version, replaced: readonly string[]): void;
  /** Removes the draft with its marks, and writes nothing after that. */
  clear(): void;
}

/**
 * The draft of one opened form. The component that calls this may exist in the browser alone, and has the person and the
 * address in its `key`. `initial` stands in the fields until somebody types. `inFields` says what stands there then, and
 * `lookedUp` is what the last look-up has found in the fields of a change. `keyed` is whether the change takes an
 * Idempotency-Key.
 */
export function useDraft(
  person: string,
  address: string,
  initial: Values,
  lookedUp?: Values,
  keyed = false,
  fieldView?: FieldView,
): Draft {
  const [opening] = useState(
    () => new Opening(`${DRAFT_PREFIX}${person}:${address}`, keyed),
  );
  const { values, ...state } = useSyncExternalStore(
    opening.subscribe,
    opening.state,
  );
  return {
    ...state,
    values: inFields(values, state.marked, initial, lookedUp, fieldView),
    hasEnded: opening.hasEnded,
    change: opening.change,
    mark: (sent) => opening.mark({ initial, lookedUp, fieldView }, sent),
    unmark: opening.unmark,
    save: opening.save,
    clear: opening.clear,
  };
}

interface State {
  /** `null` as long as nobody has typed anything. */
  values: Values | null;
  restored: boolean;
  kept: boolean;
  marked: readonly Version[];
  saved: readonly Version[];
  key: string | null;
}

/** One opening of a form, and what it writes. `useDraft` and its test make one. */
export class Opening {
  /** Where its record is in `sessionStorage`. */
  readonly #at: string;
  readonly #endings = endings;
  #isCleared = false;
  #state: State;
  readonly #listeners = new Set<() => void>();

  constructor(at: string, keyed: boolean) {
    this.#at = at;
    const found = counting(at, keyed);
    // Without the time no draft would count, so it is there before one is written.
    const kept = succeeds(haveSignedOutAt) && succeeds(() => sessionStorage);
    this.#state = {
      values: found?.values ?? null,
      marked: found?.marked ?? [],
      saved: found?.saved ?? [],
      // A new one only with a new draft: what was sent under it stays with it.
      key: keyed ? (found?.key ?? newKey()) : null,
      restored: found !== null,
      kept,
    };
  }

  readonly subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  readonly state = () => this.#state;

  readonly hasEnded = () => this.#endings !== endings;

  readonly change: Draft["change"] = (
    values,
    { requireStorage = false } = {},
  ) => {
    const { marked, saved } = this.#state;
    const kept = this.#write({ values, marked, saved });
    this.#becomes(requireStorage && !kept ? { kept } : { values, kept });
    return kept;
  };

  readonly mark = (
    {
      initial,
      lookedUp,
      fieldView,
    }: {
      initial: Values;
      lookedUp: Values | undefined;
      fieldView?: FieldView | undefined;
    },
    sent?: Values,
  ): ReturnType<Draft["mark"]> => {
    if (this.hasEnded()) return "signed_out";
    const { marked: before } = this.#state;
    const values = inFields(
      this.#state.values,
      before,
      initial,
      lookedUp,
      fieldView,
    );
    const version = { id: crypto.randomUUID(), values: sent ?? values };
    const marked = [...before, version];
    const kept = this.#write({ values, marked, saved: this.#state.saved });
    this.#becomes(kept ? { values, kept, marked } : { kept });
    return kept ? version : "not_kept";
  };

  readonly unmark = (id: string) => {
    const { values, marked: before, saved } = this.#state;
    const marked = before.filter((version) => version.id !== id);
    if (values === null || marked.length === before.length) return;
    // If that fails, the mark is still there for the next opening, which looks it up. This one knows the answer.
    this.#write({ values, marked, saved });
    this.#becomes({ marked });
  };

  readonly save = (version: Version, replaced: readonly string[]) => {
    const { values } = this.#state;
    // Only a marked version is saved, and a mark has values.
    if (values === null) return;
    const marked = this.#state.marked.filter(
      ({ id }) => !replaced.includes(id),
    );
    const saved = [...this.#state.saved, version];
    // If that fails, the mark is still there for the next opening, which looks it up.
    const kept = this.#write({ values, marked, saved });
    this.#becomes({ marked, saved, kept });
  };

  readonly clear = () => {
    if (!this.hasEnded()) remove(this.#at);
    this.#isCleared = true;
  };

  /** Everything that an opened form writes goes through here. */
  #write(record: Omit<Stored, "changedAt" | "key">): boolean {
    if (this.hasEnded() || this.#isCleared) return false;
    const { key } = this.#state;
    return succeeds(() => {
      haveSignedOutAt();
      write(this.#at, {
        ...record,
        ...(key !== null && { key }),
        changedAt: now(),
      });
    });
  }

  #becomes(changes: Partial<State>): void {
    this.#state = { ...this.#state, ...changes };
    for (const listener of this.#listeners) listener();
  }
}

/** What stands in `sessionStorage` for one form. */
interface Stored {
  values: Values;
  marked: readonly Version[];
  saved: readonly Version[];
  /** Only a form with a key writes one. */
  key?: string;
  changedAt: string;
}

function write(key: string, { saved, ...stored }: Stored): void {
  sessionStorage.setItem(
    key,
    // The draft of a form never has one.
    JSON.stringify(saved.length === 0 ? stored : { ...stored, saved }),
  );
}

/** As `now()` writes a moment, so that the order of the characters is that of the time. */
const isMoment = (found: unknown) =>
  typeof found === "string" &&
  /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(found);

/** The time of the last signing out, or `null` if there is none that can be read. */
function signedOutAt(): string | null {
  const found = localStorage.getItem(SIGNED_OUT_AT);
  return isMoment(found) ? found : null;
}

/** Throws if there is none and none can be written. */
function haveSignedOutAt(): void {
  if (signedOutAt() === null) localStorage.setItem(SIGNED_OUT_AT, now());
}

/** What is there under this key, or `null` for nothing and for what no form has written. */
function stored(key: string): Stored | null {
  const found = tried<unknown>(() =>
    JSON.parse(sessionStorage.getItem(key) ?? "null"),
  );
  if (typeof found !== "object" || found === null) return null;
  const record = found as Record<string, unknown>;
  const { changedAt, key: formKey } = record;
  const values = readValues(record.values);
  const marked = readVersions(record.marked);
  const saved = readVersions(record.saved ?? []);
  if (values === null || marked === null || saved === null) return null;
  return typeof changedAt === "string" && isMoment(changedAt)
    ? {
        values,
        marked,
        saved,
        ...(isKey(formKey) && { key: formKey }),
        changedAt,
      }
    : null;
}

/**
 * The draft of this form if it may be restored. What is there and may not be is removed. A form with a key hasn't written
 * one without a key: what it sent can't be sent again under the same one.
 */
function counting(at: string, keyed: boolean): Stored | null {
  const found = stored(at);
  const ended = tried(signedOutAt);
  if (
    found !== null &&
    ended !== null &&
    found.changedAt >= ended &&
    (!keyed || found.key !== undefined)
  )
    return found;
  remove(at);
  return null;
}

/**
 * For the error page. A refusal that is a page names the version that it is about (docs/architecture.md, "What a route
 * throws"). Its mark goes, and the text stays for the next opening. After a signing out no record is there to be changed.
 */
export function useRefusedVersion(error: unknown): void {
  useEffect(() => {
    const said: unknown = isRouteErrorResponse(error) ? error.data : null;
    if (typeof said !== "object" || said === null || !("version" in said))
      return;
    for (const key of keysOfDrafts()) {
      const found = stored(key);
      if (!found?.marked.some(({ id }) => id === said.version)) continue;
      const marked = found.marked.filter(({ id }) => id !== said.version);
      succeeds(() => {
        write(key, { ...found, marked });
      });
    }
  }, [error]);
}
