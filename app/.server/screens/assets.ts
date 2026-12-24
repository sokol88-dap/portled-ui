// What the assets screen shows: the holdings of one answer, with names from the catalog. Each row is right by itself,
// so the names may come from other answers.

import type {
  Account,
  Availability,
  HistoryStatus,
  Position,
  Positions,
} from "../../contract/api";
import { accounts, assets, institutions } from "../api/catalog";
import type { CallerApi } from "../api/client";
import { positions } from "../api/portfolio";

/** A name is `null` if the catalog didn't have it: its answer is another reading than that of the holdings. */
export interface Place {
  account: string | null;
  /** `undefined` for an account that no institution keeps, such as a wallet. */
  institution?: string | null;
}

export interface Holding {
  id: string;
  /** An account, or the two that it is on its way between. */
  place: Place | { from: Place; to: Place; sentOn: Positions["as_of"] };
  /** The code of a currency, and otherwise the name of the asset. */
  unit: string | null;
  /** `null` if the history of the holding begins later. That isn't zero. */
  quantity: Position["quantity"];
  tiedUp: Omit<Availability, "available"> | null;
  history: HistoryStatus;
  /** The day of the statement that the quantity was taken from. */
  observedOn: Positions["as_of"] | null;
}

export interface Holdings {
  day: Positions["as_of"];
  holdings: Holding[];
  /** Whether the person has an account at all. */
  recorded: boolean;
}

export async function holdingsOn(
  api: CallerApi,
  day: Positions["as_of"],
  signal: AbortSignal,
): Promise<Holdings> {
  const [held, accountList, institutionList, assetList] = await Promise.all([
    positions(api, day, signal),
    accounts(api, signal),
    institutions(api, signal),
    assets(api, {}, signal),
  ]);
  const accountsById = byId(accountList);
  const institutionsById = byId(institutionList);
  const assetsById = byId(assetList);

  const placeOf = (accountId: string): Place => {
    const account: Account | undefined = accountsById.get(accountId);
    if (account === undefined) return { account: null };
    const { label, institution_id: id } = account;
    if (id === null) return { account: label };
    return {
      account: label,
      institution: institutionsById.get(id)?.name ?? null,
    };
  };

  return {
    day: held.as_of,
    recorded: accountList.length > 0,
    holdings: held.positions.map((position) => {
      const { holder, asset_id, quantity, availability } = position;
      const asset = assetsById.get(asset_id);
      return {
        id: `${holder.kind === "transit" ? holder.operation_id : holder.account_id} ${asset_id}`,
        place:
          holder.kind === "transit"
            ? {
                from: placeOf(holder.from_account_id),
                to: placeOf(holder.to_account_id),
                sentOn: holder.sent_on,
              }
            : placeOf(holder.account_id),
        unit: asset?.fiat_code ?? asset?.name ?? null,
        quantity,
        tiedUp: availability && {
          blocked: availability.blocked,
          contractually_restricted: availability.contractually_restricted,
          pension_restricted: availability.pension_restricted,
          in_transit: availability.in_transit,
        },
        history: position.history_status,
        observedOn: position.observation?.observed_on ?? null,
      };
    }),
  };
}

function byId<Record extends { id: string }>(
  records: readonly Record[],
): Map<string, Record> {
  return new Map(records.map((record) => [record.id, record]));
}
