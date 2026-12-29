// What a form sends to its action beside the values. Only this module knows those names, which all begin with `_`.

import { data } from "react-router";

import { readValues, readVersions, type Values, type Version } from "./values";

export interface Submission {
  /**
   * New for each attempt. The answer repeats it. That of the first attempt to send a version is the ID of the version too.
   */
  id: string;
  /** The ID of the marked version that is sent, or `null` for a look-up. */
  version: string | null;
  /** The Idempotency-Key of the form, or `null` for a change that takes none. */
  key: string | null;
  /** For whom the form was rendered. */
  person: string;
  /** What to record, or `null` if the form only asks what is there. */
  values: Values | null;
  /** Every version with a mark, the one that is being sent among them. */
  marked: readonly Version[];
}

const ID = "_id";
const PERSON = "_person";
const MARKED = "_marked";
/** There for a look-up alone. */
const LOOK = "_look";
const KEY = "_key";
const VERSION = "_version";
const OURS = [ID, PERSON, MARKED, LOOK, KEY, VERSION];

export function written({
  id,
  version,
  key,
  person,
  values,
  marked,
}: Submission): FormData {
  const form = new FormData();
  for (const [name, value] of Object.entries(values ?? {}))
    // What was typed comes from the browser's storage, and may have any name.
    if (!OURS.includes(name)) form.set(name, value);
  form.set(ID, id);
  form.set(PERSON, person);
  form.set(MARKED, JSON.stringify(marked));
  if (values === null) form.set(LOOK, "yes");
  if (key !== null) form.set(KEY, key);
  if (version !== null) form.set(VERSION, version);
  return form;
}

/** Throws the page of a `400` for what `Form` never sends. */
export function readSubmission(form: FormData): Submission {
  const sent = new Map<string, FormDataEntryValue>(form);
  const values = readValues(
    Object.fromEntries([...sent].filter(([name]) => !OURS.includes(name))),
  );
  const id = sent.get(ID);
  const person = sent.get(PERSON);
  const marked = readVersions(parsed(sent.get(MARKED)));
  const isLook = sent.has(LOOK);
  const version = sent.get(VERSION) ?? null;
  const key = sent.get(KEY) ?? null;
  if (
    // A name that is there twice has one entry here.
    sent.size !== [...form].length ||
    values === null ||
    marked === null ||
    typeof id !== "string" ||
    id === "" ||
    typeof person !== "string" ||
    (version !== null && typeof version !== "string") ||
    (key !== null && typeof key !== "string") ||
    (isLook
      ? version !== null ||
        marked.length === 0 ||
        Object.keys(values).length > 0
      : !marked.some((it) => it.id === version))
  )
    throw data(null, { status: 400 });
  return {
    id,
    version,
    key,
    person,
    values: isLook ? null : values,
    marked,
  };
}

function parsed(written: FormDataEntryValue | undefined): unknown {
  if (typeof written !== "string") return undefined;
  try {
    return JSON.parse(written);
  } catch {
    return undefined;
  }
}
