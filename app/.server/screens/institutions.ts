// The person's institutions, and the countries that they can be in, in the order of their names.

import type { Country } from "../../contract/api";
import { institutions } from "../api/catalog";
import type { CallerApi } from "../api/client";
import { countries } from "../api/reference";
import { byName } from "./names";

/** Every country that there is, by name. */
export async function countryChoices(api: CallerApi): Promise<Country[]> {
  return (await countries(api)).toSorted((one, other) =>
    byName(one.name, other.name),
  );
}

/** Each institution with the name of its country, or its code if the list lacks it. */
export async function institutionsListed(api: CallerApi, signal: AbortSignal) {
  const [all, listed] = await Promise.all([
    institutions(api, signal),
    countries(api),
  ]);
  const names = new Map(listed.map(({ code, name }) => [code, name]));
  return all
    .map(({ id, name, type, country }) => ({
      id,
      name,
      type,
      country: names.get(country) ?? country,
    }))
    .sort((one, other) => byName(one.name, other.name));
}
