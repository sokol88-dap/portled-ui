import { useRef } from "react";
import { flushSync } from "react-dom";

import { Button } from "../components/button";
import { SelectField } from "../components/select-field";
import { TextAreaField } from "../components/text-area-field";
import { TextField } from "../components/text-field";
import type { Asset } from "../contract/api";
import { wordFor } from "../text/codes";
import { text } from "../text/text";
import styles from "./asset-fields.module.css";
import {
  assetNames,
  blankIdentifier,
  identifierPath,
  type IdentifierRow,
  REGISTERED_CLASSES,
  rowsOfAsset,
  SCHEMES,
  schemeOf,
  schemePath,
  withIdentifiers,
} from "./asset-values";
import type { Fields } from "./form";
import type { Values } from "./values";

const schemeLabels = {
  isin: "asset_catalog.isin",
  ticker: "asset_catalog.ticker",
  contract: "asset_catalog.contract",
} as const;

export const assetLabels = {
  name: text("asset_catalog.name"),
  class: text("asset_catalog.class"),
  identifiers: text("asset_catalog.identifiers"),
  "identifiers.*": text("asset_catalog.scheme"),
  "identifiers.*.scheme": text("asset_catalog.scheme"),
  "identifiers.*.isin.value": text("asset_catalog.isin"),
  "identifiers.*.ticker.value": text("asset_catalog.ticker"),
  "identifiers.*.ticker.exchange": text("asset_catalog.exchange"),
  "identifiers.*.contract.value": text("asset_catalog.contract"),
  "identifiers.*.contract.network": text("asset_catalog.network"),
};

export function requiredAssetFields(
  values: Values,
  creating: boolean,
): string[] {
  return assetNames(values).filter((name) => creating || name !== "class");
}

export function AssetFields({
  values,
  change,
  field,
  assetClass,
}: Fields & { assetClass?: Asset["class"] }) {
  const rows = rowsOfAsset(values);
  const list = useRef<HTMLFieldSetElement>(null);
  const add = useRef<HTMLButtonElement>(null);
  const { readOnly } = field("name");
  const changeRow = (index: number, row: IdentifierRow) => {
    change(withIdentifiers(values, rows.with(index, row)));
  };
  return (
    <>
      <TextAreaField {...field("name")} label={assetLabels.name} />
      {assetClass === undefined ? (
        <SelectField {...field("class")} label={assetLabels.class}>
          <option value="">{text("asset_catalog.choose_class")}</option>
          {REGISTERED_CLASSES.map((one) => (
            <option key={one} value={one}>
              {wordFor("AssetClass", one)}
            </option>
          ))}
        </SelectField>
      ) : (
        <dl>
          <dt>{assetLabels.class}</dt>
          <dd>{wordFor("AssetClass", assetClass)}</dd>
        </dl>
      )}
      <fieldset className={styles.identifiers} ref={list}>
        <legend>{assetLabels.identifiers}</legend>
        {rows.map((row, index) => {
          const { scheme } = row;
          const IdentifierField = scheme === "isin" ? TextField : TextAreaField;
          return (
            <fieldset className={styles.row} key={row.key}>
              <legend>
                {text("asset_catalog.identifier_row", { number: index + 1 })}
              </legend>
              <SelectField
                {...field(schemePath(index))}
                label={text("asset_catalog.scheme")}
                onChange={({ currentTarget: { value } }) => {
                  changeRow(index, {
                    ...blankIdentifier(row.key),
                    scheme: schemeOf(value),
                  });
                }}
              >
                <option value="">{text("asset_catalog.choose_scheme")}</option>
                {SCHEMES.map((one) => (
                  <option key={one} value={one}>
                    {text(schemeLabels[one])}
                  </option>
                ))}
              </SelectField>
              {scheme !== "" && (
                <IdentifierField
                  key={scheme}
                  {...field(identifierPath(index, scheme, "value"))}
                  label={text(schemeLabels[scheme])}
                  onChange={({ currentTarget: { value } }) => {
                    changeRow(index, { ...row, value });
                  }}
                />
              )}
              {scheme === "ticker" && (
                <TextAreaField
                  {...field(identifierPath(index, scheme, "exchange"))}
                  label={text("asset_catalog.exchange")}
                  onChange={({ currentTarget: { value } }) => {
                    changeRow(index, { ...row, exchange: value });
                  }}
                />
              )}
              {scheme === "contract" && (
                <TextAreaField
                  {...field(identifierPath(index, scheme, "network"))}
                  label={text("asset_catalog.network")}
                  onChange={({ currentTarget: { value } }) => {
                    changeRow(index, { ...row, network: value });
                  }}
                />
              )}
              <div>
                <Button
                  disabled={readOnly}
                  onClick={({ detail }) => {
                    if (detail > 1) return;
                    change(withIdentifiers(values, rows.toSpliced(index, 1)));
                    add.current?.focus();
                  }}
                >
                  {text("asset_catalog.remove_identifier")}
                </Button>
              </div>
            </fieldset>
          );
        })}
        <div>
          <Button
            ref={add}
            disabled={readOnly}
            onClick={({ detail }) => {
              if (detail > 1) return;
              flushSync(() => {
                change(
                  withIdentifiers(values, [
                    ...rows,
                    blankIdentifier(crypto.randomUUID()),
                  ]),
                );
              });
              list.current
                ?.querySelector<HTMLSelectElement>(
                  `select[name="${schemePath(rows.length)}"]`,
                )
                ?.focus();
            }}
          >
            {text("asset_catalog.add_identifier")}
          </Button>
        </div>
      </fieldset>
    </>
  );
}

/** The catalog and its forms show each identifier with the qualifier the ledger gives it. */
export function AssetIdentifiers({
  identifiers,
  fiat_code = null,
}: Pick<Asset, "identifiers"> & { fiat_code?: string | null }) {
  if (fiat_code !== null) return <bdi>{fiat_code}</bdi>;
  if (identifiers.length === 0) return text("asset_catalog.no_identifiers");
  return (
    <ul className={styles.stated}>
      {identifiers.map((one, index) => (
        <li key={index}>
          <bdi>{one.value}</bdi>
          {one.scheme === "ticker" && (
            <>
              {" · "}
              <bdi>{one.exchange}</bdi>
            </>
          )}
          {one.scheme === "contract" && (
            <>
              {" · "}
              <bdi>{one.network}</bdi>
            </>
          )}
          <span className={styles.scheme}>
            {text(schemeLabels[one.scheme])}
          </span>
        </li>
      ))}
    </ul>
  );
}
