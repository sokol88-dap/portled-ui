import type { SubmitEvent } from "react";
import { useLocation, useNavigate } from "react-router";

import { pageFailure } from "../.server/api/page-failure";
import { currencies } from "../.server/api/reference";
import {
  catalogOf,
  operationList,
  type OperationList as List,
} from "../.server/screens/operations";
import { Button } from "../components/button";
import { DateField } from "../components/date-field";
import { useAddressValues } from "../components/form-values";
import { nameOfPlace } from "../components/names";
import { OperationList, OperationRow } from "../components/operation-row";
import { Page } from "../components/page";
import { PageLinks } from "../components/page-links";
import { SelectField } from "../components/select-field";
import { callerContext, viewContext } from "../context";
import { reasonText, wordFor } from "../text/codes";
import { text } from "../text/text";
import {
  filteredBy,
  type FilterName,
  readFilters,
  TYPES,
} from "../view/filters";
import { useNextSearch } from "../view/next-search";
import { readPageStart } from "../view/paging";
import { shownDay } from "../view/view";
import type { Route } from "./+types/operations";
import styles from "./operations.module.css";

/** `null` if the address names a day that no calendar has. Then the ledger isn't asked for anything. */
export async function loader({ request, url, context }: Route.LoaderArgs) {
  if (shownDay(context.get(viewContext)) === null) return null;
  const { api } = context.get(callerContext);
  try {
    const { names, accounts, assets } = await catalogOf(
      api,
      await currencies(api),
      request.signal,
    );
    const { filters, refused } = readFilters(url.searchParams, {
      accounts: accounts.map(({ id }) => id),
      assets: assets.map(({ id }) => id),
    });
    const { account, asset, type, from, to } = filters;
    return {
      choices: { accounts, assets },
      filters,
      refused,
      list:
        refused.length > 0
          ? null
          : await operationList(
              api,
              {
                ...(account !== null && { account_id: account }),
                ...(asset !== null && { asset_id: asset }),
                ...(type !== null && { type }),
                ...(from !== null && { from_date: from }),
                ...(to !== null && { to_date: to }),
              },
              readPageStart(url.searchParams),
              names,
              request.signal,
            ),
    };
  } catch (error) {
    throw pageFailure(error);
  }
}

export const meta: Route.MetaFunction = () => [
  { title: text("page.title", { page: text("operations.title") }) },
];

type Shown = NonNullable<Route.ComponentProps["loaderData"]>;

export default function Operations({ loaderData }: Route.ComponentProps) {
  return (
    <Page title={text("operations.title")}>
      {loaderData === null ? (
        <p>{text("assets.no_day")}</p>
      ) : (
        <>
          <p className={styles.quiet}>{text("list.all_days")}</p>
          <FilterForm {...loaderData} />
          {loaderData.list === null ? (
            <p>{text("list.refused")}</p>
          ) : (
            <Entries
              {...loaderData.list}
              isFiltered={Object.values(loaderData.filters).some(
                (it) => it !== null,
              )}
            />
          )}
        </>
      )}
    </Page>
  );
}

/**
 * Its fields go into the address together. Before the browser has the script it sends the form itself, to the same
 * address, with the empty fields too.
 */
function FilterForm({ choices, filters, refused }: Shown) {
  const { pathname } = useLocation();
  // With a date and a currency that are still being asked for, or this would undo them.
  const search = useNextSearch();
  const navigate = useNavigate();
  const values = {
    account: filters.account ?? "",
    asset: filters.asset ?? "",
    type: filters.type ?? "",
    from: filters.from ?? "",
    to: filters.to ?? "",
  };
  const form = useAddressValues(values);
  const refusalOf = (name: FilterName, words: string) =>
    refused.includes(name) && words;
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    void navigate(
      {
        pathname,
        search: filteredBy(search, new FormData(event.currentTarget)),
      },
      { preventScrollReset: true },
    );
  };
  return (
    <form
      ref={form}
      method="get"
      action={pathname}
      onSubmit={submit}
      className={styles.filters}
      aria-label={text("list.filter")}
    >
      {[...search]
        .filter(([name]) => name === "on" || name === "in")
        .map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
      <SelectField
        label={text("list.account")}
        name="account"
        defaultValue={values.account}
        refusal={refusalOf("account", text("list.not_yours"))}
      >
        <option value="">{text("list.any_account")}</option>
        {choices.accounts.map(({ id, place }) => (
          <option key={id} value={id}>
            {nameOfPlace(place)}
          </option>
        ))}
      </SelectField>
      <SelectField
        label={text("list.asset")}
        name="asset"
        defaultValue={values.asset}
        refusal={refusalOf("asset", text("list.not_yours"))}
      >
        <option value="">{text("list.any_asset")}</option>
        {choices.assets.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </SelectField>
      <SelectField
        label={text("list.type")}
        name="type"
        defaultValue={values.type}
        refusal={refusalOf("type", text("list.not_yours"))}
      >
        <option value="">{text("list.any_type")}</option>
        {TYPES.map((type) => (
          <option key={type} value={type}>
            {wordFor("OperationType", type)}
          </option>
        ))}
      </SelectField>
      <DateField
        label={text("list.from")}
        name="from"
        defaultValue={filters.from ?? undefined}
        refusal={refusalOf("from", reasonText("invalid_date"))}
      />
      <DateField
        label={text("list.to")}
        name="to"
        defaultValue={filters.to ?? undefined}
        refusal={refusalOf("to", reasonText("invalid_date"))}
      />
      <div className={styles.show}>
        <Button type="submit">{text("list.show")}</Button>
      </div>
    </form>
  );
}

/** Where the links from one page of the operations to another lead to. */
const LIST = "operations";

function Entries({
  entries,
  older,
  isNewest,
  isFiltered,
}: List & { isFiltered: boolean }) {
  return (
    // It takes the focus only from a link to another page.
    <div id={LIST} tabIndex={-1} className={styles.entries}>
      {entries.length === 0 ? (
        <p>
          {text(isFiltered || !isNewest ? "list.none_match" : "list.empty")}
        </p>
      ) : (
        <OperationList label={text("operations.title")}>
          {entries.map((entry) => (
            <OperationRow key={entry.id} {...entry} />
          ))}
        </OperationList>
      )}
      <PageLinks older={older} isNewest={isNewest} list={LIST} />
    </div>
  );
}
