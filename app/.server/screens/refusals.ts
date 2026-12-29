// What the reason of a refusal says beside its words, for any change: what would be short, and the operations that are in
// the way. The API states IDs, so the names are read here, and only what the screen shows goes on.

import type { Currency, Shortfall } from "../../contract/api";
import type { CallerApi } from "../api/client";
import { operationWith } from "../api/ledger";
import { currencies } from "../api/reference";
import type { ApiRefused } from "../api/results";
import { ifAnswered } from "./frame";
import { namesFor, type Names } from "./names";

/** The words for an account and a unit, or none if the ledger can't be asked for them now. */
export async function unitAndPlace(
  api: CallerApi,
  { accountId, assetId }: { accountId: string; assetId: string },
  listed: readonly Currency[],
  signal: AbortSignal,
) {
  const names: Pick<Names, "placeOf" | "unitOf"> | null = await ifAnswered(
    namesFor(api, listed, signal),
  );
  const unit = names?.unitOf(assetId);
  return {
    place: names?.placeOf(accountId) ?? { account: null },
    unit: {
      name: unit?.name ?? null,
      minorUnits: unit?.minorUnits ?? null,
    },
  };
}

/**
 * `currency` is the code by which the refused request named what it moves, if it did. The ledger takes the asset that it
 * made for a new currency back with the refused change, so the catalog may lack the asset of a shortfall. Then the code
 * and the minor units of the API's list say what it is.
 */
async function shortOf(
  api: CallerApi,
  { holder, asset_id, quantity, on, bucket }: Shortfall,
  currency: string | null | undefined,
  signal: AbortSignal,
) {
  const listed = (await ifAnswered(currencies(api))) ?? [];
  const { place, unit } = await unitAndPlace(
    api,
    { accountId: holder.account_id, assetId: asset_id },
    listed,
    signal,
  );
  const named =
    unit.name === null && currency
      ? {
          name: currency,
          minorUnits:
            listed.find(({ code }) => code === currency)?.minor_units ?? null,
        }
      : unit;
  return {
    accountId: holder.account_id,
    place,
    unit: named,
    quantity,
    on,
    bucket,
  };
}

/** `undefined` if the refusal says nothing more, or nothing of it can be read. */
export async function refusalDetails(
  api: CallerApi,
  { details }: ApiRefused,
  {
    currency,
    signal,
  }: { currency: string | null | undefined; signal: AbortSignal },
) {
  const { shortfall, operation_ids } = details;
  const [short, operations] = await Promise.all([
    shortfall && shortOf(api, shortfall, currency, signal),
    operation_ids &&
      ifAnswered(
        Promise.all(operation_ids.map((id) => operationWith(api, id, signal))),
      ),
  ]);
  if (!short && !operations) return undefined;
  return {
    ...(short && { shortfall: short }),
    ...(operations && {
      operations: operations.map(({ id, type, occurred_on }) => ({
        id,
        type,
        on: occurred_on,
      })),
    }),
  };
}
