// A ledger that takes money in and out under an Idempotency-Key, as portled-api keeps one (accounting.md, "Idempotency"):
// a refused change rolls back and its key with it, the same key and content get the first answer again, and the same key
// with other content gets 409. It works nothing out.

import { isDeepStrictEqual } from "node:util";

import type {
  CashInRequest,
  CashOutRequest,
  Operation,
} from "../../app/contract/api";
import {
  currency,
  detail,
  id,
  leg,
  operation,
  type Portfolio,
} from "./portfolio";
import { Refusal, type StandInApi } from "./stand-in-api";

export type CashRequest = CashInRequest | CashOutRequest;

export interface Keeping {
  /** Each entry that it has recorded, in its order. */
  readonly recorded: Operation[];
  /** Throws before the key is looked at, as the check of access does. */
  before?: ((body: CashRequest) => void) | undefined;
  /** Throws for a key that is free, and the key stays free: what is refused is rolled back. */
  refuse?: ((body: CashRequest) => void) | undefined;
}

export function keeps(
  api: StandInApi,
  { subject }: { subject: string },
  mine: Portfolio,
): Keeping {
  const used = new Map<string, { body: unknown; made: Operation }>();
  const keeping: Keeping = { recorded: [] };
  api.for(subject).answers("POST /operations", ({ headers, body }) => {
    // The stand-in has held it against the contract.
    const sent = body as CashRequest;
    keeping.before?.(sent);
    const key = headers["idempotency-key"];
    if (key === undefined) throw new Refusal(422, "validation_error");
    const first = used.get(key);
    if (first !== undefined) {
      if (!isDeepStrictEqual(first.body, sent))
        throw new Refusal(409, "idempotency_key_reused");
      return first.made;
    }
    keeping.refuse?.(sent);
    const made = recordedOf(mine, sent, keeping.recorded.length);
    keeping.recorded.push(made);
    mine.details.push(detail(made));
    used.set(key, { body: sent, made });
    return made;
  });
  return keeping;
}

/** The ID of the entry that it records after so many others. */
export const madeId = (count = 0) => id(500 + count);

function recordedOf(
  mine: Portfolio,
  sent: CashRequest,
  count: number,
): Operation {
  let asset = sent.asset_id;
  if (!asset) {
    const code = sent.currency ?? "";
    let fiat = mine.assets.find((it) => it.fiat_code === code);
    if (fiat === undefined) {
      fiat = currency(id(600 + count), code, code);
      mine.assets.push(fiat);
    }
    asset = fiat.id;
  }
  const quantity =
    sent.type === "cash_in" ? sent.quantity : `-${sent.quantity}`;
  return operation(500 + count, sent.type, sent.booked_on, [
    leg(sent.type, sent.account_id, asset, quantity, sent.booked_on),
  ]);
}
