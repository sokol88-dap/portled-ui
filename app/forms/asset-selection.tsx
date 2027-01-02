import { createContext, useContext, useEffect, useEffectEvent } from "react";
import { href, useLocation, useNavigate } from "react-router";

import { LinkButton } from "../components/button";
import { text } from "../text/text";
import {
  ASSET_REGISTRATION,
  entryPath,
  queryOf,
  searchOf,
  USE_ASSET,
  viewPath,
} from "../view/view";
import type { Fields } from "./form";
import { newKey } from "./key";
import type { Values } from "./values";

const REGISTRATION = "_assetRegistration";
const TARGET = "_assetTarget";

export const AssetRegistration = createContext<
  ((target: string) => string | null) | null
>(null);

export function RegisterAsset({
  target,
  readOnly,
  label = text("asset_catalog.add"),
}: {
  target: string;
  readOnly: boolean;
  label?: string;
}) {
  const here = useLocation();
  const navigate = useNavigate();
  const start = useContext(AssetRegistration);
  if (readOnly || start === null) return null;
  const path = href("/assets/new");
  const view = searchOf(here);
  return (
    <div>
      <LinkButton
        to={viewPath(path, view)}
        onClick={(event) => {
          if (
            event.button !== 0 ||
            event.metaKey ||
            event.ctrlKey ||
            event.altKey ||
            event.shiftKey
          )
            return;
          event.preventDefault();
          const registration = start(target);
          if (registration === null) return;
          const query = new URLSearchParams({
            [ASSET_REGISTRATION]: registration,
          });
          void navigate(viewPath(entryPath(path + queryOf(query), here), view));
        }}
      >
        {label}
      </LinkButton>
    </div>
  );
}

/** Keep the destination and a one-use registration token in the originating draft. */
export function useAssetRegistration({
  values,
  change,
  readOnly,
  select,
}: {
  values: Values;
  change: Fields["change"];
  readOnly: boolean;
  select: (assetId: string, target: string, next: Values) => void;
}) {
  const here = useLocation();
  const navigate = useNavigate();
  const returned = useEffectEvent(() => {
    const query = new URLSearchParams(here.search);
    const selection = query.get(USE_ASSET);
    const { [REGISTRATION]: pending, [TARGET]: target, ...next } = values;
    if (pending !== undefined) {
      const separator = selection?.indexOf(":") ?? -1;
      if (
        target &&
        selection !== null &&
        separator > 0 &&
        selection.slice(separator + 1) === pending
      )
        select(selection.slice(0, separator), target, next);
      else change(next);
    }
    if (selection !== null) {
      query.delete(USE_ASSET);
      const state: unknown = here.state;
      void navigate(here.pathname + queryOf(query), {
        replace: true,
        preventScrollReset: true,
        state,
      });
    }
  });
  // Opening the entry again also clears a pending registration if the person came back without selecting an asset.
  useEffect(() => {
    if (!readOnly) returned();
  }, [here.key, readOnly]);

  return (target: string) => {
    const token = newKey();
    const kept = change(
      { ...values, [REGISTRATION]: token, [TARGET]: target },
      { requireStorage: true },
    );
    return kept ? token : null;
  };
}
