// Sends one balance to the ledger, for the page that adds them and for the form that corrects one.

import type { CallerApi } from "../.server/api/client";
import { recordBalance } from "../.server/api/ledger";
import { balanceRefusal } from "../.server/screens/balances";
import type { SnapshotRequest } from "../contract/api";
import { sendChange } from "./send.server";

export function sendBalance<Current>(
  api: CallerApi,
  {
    body,
    signal,
    ...change
  }: {
    /** That of the submission. */
    id: string;
    /** That of the marked version that is sent. */
    version: string | null;
    /** Makes the request. What it asks the ledger for that may fail, and then nothing was sent. */
    body: () => Promise<SnapshotRequest>;
    /** That of the request of the browser, for what is read. The change itself doesn't get it. */
    signal: AbortSignal;
    /** Where a save leads. */
    to: string;
    /** The names that the page has a field for. */
    fieldNames: readonly string[];
    /** What the ledger holds now, for an outcome that nobody knows. */
    lookUp: () => Promise<Current | null>;
  },
) {
  let sent: SnapshotRequest | null = null;
  return sendChange({
    ...change,
    send: async () => {
      sent = await body();
      // Without the signal of the request: a browser that leaves mustn't make the outcome unknown.
      const { observed_on } = await recordBalance(api, sent);
      return observed_on;
    },
    details: async (error) =>
      sent === null ? undefined : balanceRefusal(api, error, sent, signal),
  });
}
