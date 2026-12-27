// The fields of an institution, and what the ledger has of each version that was sent of one. For the form that makes an
// institution and for the one that changes it.

import { SelectField } from "../components/select-field";
import { TextField } from "../components/text-field";
import type {
  Country,
  Institution,
  InstitutionTypeInput,
} from "../contract/api";
import { wordFor } from "../text/codes";
import { Text, text } from "../text/text";
import type { Fields } from "./form";
import { valueOf, type Values, type Version } from "./values";
import { VersionThere } from "./version-there";
import styles from "./version-there.module.css";

export const INSTITUTION_FIELDS = ["name", "type", "country"] as const;

const TYPES: readonly string[] = [
  "bank",
  "broker",
  "exchange",
  "pension_provider",
  "other",
] satisfies InstitutionTypeInput[];

/** What the labels of the fields say, also at the top for what is refused. */
export const institutionLabels = () => ({
  name: text("institution.name"),
  type: text("institution.type"),
  country: text("institution.country"),
});

export function InstitutionFields({
  field,
  countries,
  stored,
}: Pick<Fields, "field"> & {
  countries: readonly Country[];
  /** What the ledger has of the one that is changed. It can be a type or a country that isn't among the choices. */
  stored?: Pick<Institution, "type" | "country">;
}) {
  // What isn't among the choices and has to be shown all the same: what was loaded, and what a look-up has found since.
  const others = (
    listed: readonly string[],
    ...found: readonly (string | undefined)[]
  ) =>
    [...new Set(found)].filter(
      (it): it is string => !!it && !listed.includes(it),
    );
  return (
    <>
      <TextField
        {...field("name")}
        label={text("institution.name")}
        autoComplete="off"
      />
      <SelectField {...field("type")} label={text("institution.type")}>
        <option value="">{text("institution.choose_type")}</option>
        {[...TYPES, ...others(TYPES, stored?.type, field("type").value)].map(
          (type) => (
            <option key={type} value={type}>
              {wordFor("InstitutionType", type)}
            </option>
          ),
        )}
      </SelectField>
      <SelectField {...field("country")} label={text("institution.country")}>
        <option value="">{text("institution.choose_country")}</option>
        {countries.map(({ code, name }) => (
          <option key={code} value={code}>
            {name}
          </option>
        ))}
        {others(
          countries.map(({ code }) => code),
          stored?.country,
          field("country").value,
        ).map((code) => (
          <option key={code} value={code}>
            {code}
          </option>
        ))}
      </SelectField>
    </>
  );
}

/** What the ledger has now that a version is about. */
export interface InstitutionThere {
  version: string;
  /** `null` for a version of a change that has sent nothing. */
  isThere: boolean | null;
  /** What a version of a change has sent. Only that is said of it, because the rest may be old. */
  sent?: Values;
  has: readonly Pick<Institution, "name" | "type" | "country">[];
}

/** Each version in its own words, whether the ledger has it, and what it has now. */
export function InstitutionsThere({
  current,
  marked,
  countries,
}: {
  current: readonly InstitutionThere[];
  marked: readonly Version[];
  countries: readonly Country[];
}) {
  const countryName = (wanted: string) =>
    countries.find(({ code }) => code === wanted)?.name ?? wanted;
  const sentence = (one: Pick<Institution, "name" | "type" | "country">) => (
    <Text
      id="institution.sentence"
      values={{
        name: <bdi>{one.name}</bdi>,
        type: wordFor("InstitutionType", one.type),
        country: countryName(one.country),
      }}
    />
  );
  /** Only what a change has sent. */
  const sentWords = ({ name, type, country }: Values) => {
    if (name === undefined && type === undefined && country === undefined)
      return text("form.unchanged");
    return (
      <>
        {name !== undefined && (
          <span className={styles.sent}>
            <Text id="institution.named" values={{ name: <bdi>{name}</bdi> }} />
          </span>
        )}
        {type !== undefined && (
          <span className={styles.sent}>
            {text("institution.typed", {
              type: wordFor("InstitutionType", type),
            })}
          </span>
        )}
        {country !== undefined && (
          <span className={styles.sent}>
            {text("institution.located", { country: countryName(country) })}
          </span>
        )}
      </>
    );
  };
  return marked.map(({ id, values }) => {
    const {
      isThere = false,
      sent,
      has = [],
    } = current.find(({ version }) => version === id) ?? {};
    return (
      <VersionThere
        key={id}
        id={id}
        title={
          sent === undefined
            ? sentence({
                name: valueOf(values, "name"),
                type: valueOf(values, "type"),
                country: valueOf(values, "country"),
              })
            : sentWords(sent)
        }
        isThere={isThere}
      >
        {has.length === 0 ? (
          <p className={styles.quiet}>{text("institution.none_of_name")}</p>
        ) : (
          <>
            <p className={styles.quiet}>{text("form.has_now")}</p>
            <ul className={styles.list}>
              {has.map((one, index) => (
                <li key={index}>{sentence(one)}</li>
              ))}
            </ul>
          </>
        )}
      </VersionThere>
    );
  });
}
