// The Idempotency-Key of a form (ADR-0008): one for each opened form, made in the browser with its draft, and never anew
// because the content changed.

export function newKey(): string {
  return crypto.randomUUID();
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Whether it is written as a key is. What comes from storage or from a request can be anything. */
export function isKey(found: unknown): found is string {
  return typeof found === "string" && UUID.test(found);
}
