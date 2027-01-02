import { asset } from "../.server/api/catalog";
import type { CallerApi } from "../.server/api/client";
import { isId, notFound } from "../.server/api/page-failure";
import type { ApiRefused } from "../.server/api/results";
import { refused, type RefusalDetails } from "../forms/answer";
import { assetSelectionPath } from "../forms/asset-selection-path";
import { assetNames } from "../forms/asset-values";
import { valueOf, type Values } from "../forms/values";

export async function editableAsset(
  api: CallerApi,
  assetId: string,
  signal: AbortSignal,
  version?: string,
) {
  const one = await asset(api, assetId, signal);
  if (one.class === "fiat") throw notFound(version);
  return one;
}

export function existingAsset(
  error: ApiRefused,
  entry?: { back: string; registration: string | null },
): RefusalDetails | undefined {
  const { asset_id: assetId } = error.details;
  if (error.reason !== "asset_identifier_exists" || !assetId || !isId(assetId))
    return undefined;
  const useTo =
    entry === undefined
      ? undefined
      : assetSelectionPath(entry.back, assetId, entry.registration);
  return { existingAsset: { assetId, ...(useTo !== undefined && { useTo }) } };
}

export function invalidAsset(id: string, values: Values, creating: boolean) {
  const assetClass = valueOf(values, "class");
  const path =
    creating && assetClass !== "security" && assetClass !== "crypto"
      ? "class"
      : "identifiers";
  return refused(
    id,
    {
      status: 422,
      reason: "validation_error",
      retryAfter: null,
      fields: [{ path, reason: "invalid_variant" }],
    },
    assetNames(values),
  );
}
