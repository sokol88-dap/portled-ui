// What a form sends to its action beside the values. Only this module knows those names, which all begin with `_`.

import { data } from "react-router";

import { readValues, readVersions, type Values, type Version } from "./values";

export interface Submission {
  /** New for each submission. For a save it is the ID of the version. The answer repeats it. */
  id: string;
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
const OURS = [ID, PERSON, MARKED, LOOK];

export function written({ id, person, values, marked }: Submission): FormData {
  const form = new FormData();
  for (const [name, value] of Object.entries(values ?? {}))
    // What was typed comes from the browser's storage, and may have any name.
    if (!OURS.includes(name)) form.set(name, value);
  form.set(ID, id);
  form.set(PERSON, person);
  form.set(MARKED, JSON.stringify(marked));
  if (values === null) form.set(LOOK, "yes");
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
  if (
    // A name that is there twice has one entry here.
    sent.size !== [...form].length ||
    values === null ||
    marked === null ||
    typeof id !== "string" ||
    id === "" ||
    typeof person !== "string" ||
    (isLook
      ? marked.length === 0 || Object.keys(values).length > 0
      : !marked.some((version) => version.id === id))
  )
    throw data(null, { status: 400 });
  return { id, person, values: isLook ? null : values, marked };
}

function parsed(written: FormDataEntryValue | undefined): unknown {
  if (typeof written !== "string") return undefined;
  try {
    return JSON.parse(written);
  } catch {
    return undefined;
  }
}
