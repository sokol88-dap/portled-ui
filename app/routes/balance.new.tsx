// What an account held at the end of a day, for several things at once. Each row is a request of its own, and takes no
// key. What a row is about comes from the browser, so the action checks it against what the person has.

import { useRef } from "react";
import { href } from "react-router";

import { isId, notFound, pageFailure } from "../.server/api/page-failure";
import { currencies } from "../.server/api/reference";
import {
  balancesThere,
  type BalancesThere as There,
  canRecordBalance,
  newBalances,
  type Target,
} from "../.server/screens/balances";
import { AmountField } from "../components/amount-field";
import { Button } from "../components/button";
import { CurrencyOptions } from "../components/currency-options";
import { DateField } from "../components/date-field";
import { HoldingPlace } from "../components/holding";
import { nameOfUnit } from "../components/names";
import { Page } from "../components/page";
import { SelectField } from "../components/select-field";
import { TextField } from "../components/text-field";
import { callerContext, viewContext } from "../context";
import { otherPerson } from "../forms/answer";
import {
  AssetRegistration,
  RegisterAsset,
  useAssetRegistration,
} from "../forms/asset-selection";
import {
  BalancesThere,
  OpeningThere,
  PartsFields,
  PurposeFields,
  SentBalance,
} from "../forms/balance-fields";
import {
  AMOUNTS,
  balanceRequest,
  NEW_NAMES,
  PARTS,
} from "../forms/balance-values";
import type { Fields } from "../forms/form";
import type { Row } from "../forms/row-values";
import { Rows } from "../forms/rows";
import { readSubmission } from "../forms/submission";
import { valueOf, type Values } from "../forms/values";
import { text } from "../text/text";
import { shownDay } from "../view/view";
import type { Route } from "./+types/balance.new";
import styles from "./balance.module.css";
import { sendBalance } from "./send-balance.server";
import { lookedUp, readNow, wayBack } from "./send.server";

const backFrom = (search: URLSearchParams, accountId: string) =>
  wayBack(
    search,
    "/accounts/:accountId/balances/new",
    href("/accounts/:accountId", { accountId }),
  );

/** `null` if the address names a day that no calendar has. Then the ledger isn't asked for anything. */
export async function loader({
  request,
  url,
  params: { accountId },
  context,
}: Route.LoaderArgs) {
  if (!isId(accountId)) throw notFound();
  const day = shownDay(context.get(viewContext));
  if (day === null) return null;
  const { api, person } = context.get(callerContext);
  try {
    const listed = await currencies(api);
    return {
      person: person.id,
      day,
      back: backFrom(url.searchParams, accountId),
      ...(await newBalances(api, accountId, day, listed, request.signal)),
    };
  } catch (error) {
    throw pageFailure(error);
  }
}

export async function action({
  request,
  url,
  params: { accountId },
  context,
}: Route.ActionArgs) {
  const { api, person } = context.get(callerContext);
  const submission = readSubmission(await request.formData());
  const { id, version, values, marked } = submission;
  if (submission.person !== person.id) return otherPerson(id);
  if (!isId(accountId)) throw notFound(id);
  const fixed = { account_id: accountId };
  const lookUp = () =>
    readNow(() =>
      balancesThere(
        api,
        accountId,
        marked.map((version) => ({
          version: version.id,
          request: balanceRequest(version.values, NEW_NAMES, fixed),
        })),
        request.signal,
      ),
    );
  if (values === null) return lookedUp(id, await lookUp());
  return sendBalance(api, {
    id,
    version,
    signal: request.signal,
    // A row can name anything, so nothing is recorded before it is known to name what is the person's.
    body: async () => {
      const sent = balanceRequest(values, NEW_NAMES, fixed);
      if (!(await canRecordBalance(api, sent, request.signal)))
        throw notFound(id);
      return sent;
    },
    to: backFrom(url.searchParams, accountId),
    fieldNames: ["observed_on", "purpose", "source", "quantity", ...PARTS],
    lookUp,
  });
}

export const meta: Route.MetaFunction = () => [
  { title: text("page.title", { page: text("balance.title_new") }) },
];

export default function AddBalances({ loaderData }: Route.ComponentProps) {
  return (
    <Page title={text("balance.title_new")}>
      {loaderData === null ? (
        <p>{text("assets.no_day")}</p>
      ) : (
        <Balances {...loaderData} />
      )}
    </Page>
  );
}

type Shown = NonNullable<Route.ComponentProps["loaderData"]>;

/** A row with what its fields and its words need. */
interface BalanceRow extends Row {
  /** The currency's code, or the asset's name. */
  name: string | null;
  isCurrency: boolean;
  minorUnits: number | null;
}

const { compare } = new Intl.Collator("en", { numeric: true });

function Balances({
  person,
  day,
  back,
  place,
  followsStatements,
  targets,
  assets,
  choices,
  minorUnits,
}: Shown) {
  const names = new Map(assets.map(({ id, name }) => [id, name]));
  /** A currency is one row, by its code, whether or not it has an asset yet. */
  const rowFor = (target: Target): BalanceRow => {
    const common = {
      fields: ["quantity", ...PARTS, "adopt_as_opening"],
      required: ["quantity", "purpose", "observed_on", "source"],
    };
    if ("currency" in target)
      return {
        ...common,
        key: `currency ${target.currency}`,
        about: { currency: target.currency },
        name: target.currency,
        isCurrency: true,
        minorUnits: minorUnits[target.currency] ?? null,
      };
    return {
      ...common,
      key: `asset ${target.assetId}`,
      about: { asset_id: target.assetId },
      name: names.get(target.assetId) ?? null,
      isCurrency: false,
      minorUnits: null,
    };
  };
  const accounts = new Set(
    targets.flatMap((target) =>
      "currency" in target ? [target.currency] : [],
    ),
  );
  const persons = new Set(choices.own.map(({ code }) => code));
  /** The account's own currencies, then the person's, then the other ones, and after all of them the assets. */
  const rank = ({ isCurrency, name }: BalanceRow) => {
    if (!isCurrency) return 3;
    if (accounts.has(name ?? "")) return 0;
    return persons.has(name ?? "") ? 1 : 2;
  };
  /** For what was added or sent and is in the list no more. The browser's storage can hold anything. */
  const rowOf = (sent: Values): BalanceRow | null => {
    const currency = valueOf(sent, "currency");
    const assetId = valueOf(sent, "asset_id");
    if (Object.hasOwn(minorUnits, currency)) return rowFor({ currency });
    return names.has(assetId) ? rowFor({ assetId }) : null;
  };

  return (
    <>
      <p>
        <HoldingPlace place={place} />
      </p>
      <Rows<BalanceRow, There[]>
        person={person}
        back={back}
        initial={{
          purpose: followsStatements ? "statement" : "",
          observed_on: day,
          source: "",
        }}
        rows={targets.map(rowFor)}
        // In each of these a currency stands by its code, and an asset by its name.
        order={(one, other) =>
          rank(one) - rank(other) || compare(one.name ?? "", other.name ?? "")
        }
        rowOf={rowOf}
        amounts={AMOUNTS}
        signedAmounts
        labels={{
          account_id: text("account.title"),
          asset_id: text("account.asset"),
          currency: text("account.asset"),
          quantity: text("account.held"),
          observed_on: text("balance.day"),
          purpose: text("balance.purpose"),
          source: text("balance.source"),
          document_date: text("balance.document_date"),
          available: text("balance.available"),
          blocked: text("balance.blocked"),
          restricted: text("balance.restricted"),
          in_transit: text("balance.in_transit"),
          adopt_as_opening: text("balance.adopt"),
        }}
        submitLabel={text("form.save")}
        showCurrent={(current, marked) => ({
          there: current
            .filter(({ isThere }) => isThere)
            .map(({ version }) => version),
          content: (
            <BalancesThere
              current={current}
              marked={marked}
              unitOf={(values) =>
                rowOf(values) ?? { name: null, minorUnits: null }
              }
            />
          ),
        })}
        common={({ field }) => (
          <>
            <PurposeFields
              field={field}
              followsStatements={followsStatements}
            />
            <DateField
              {...field("observed_on")}
              label={text("balance.day")}
              hint={text("balance.day_hint")}
            />
            <TextField
              {...field("source")}
              label={text("balance.source")}
              hint={text("balance.source_hint")}
            />
          </>
        )}
        title={(row) => <bdi>{nameOfUnit(row)}</bdi>}
        sentence={(row, sent) => <SentBalance values={sent} unit={row} />}
        adding={(add, shown, draft) => (
          <Adder
            choices={choices}
            assets={assets}
            shown={shown}
            {...draft}
            onAdd={(target, next) => {
              add(rowFor(target), next);
            }}
          />
        )}
      >
        {(row, fields, refused, common) => (
          <>
            <AmountField
              {...fields.field("quantity")}
              label={text("balance.held", { unit: nameOfUnit(row) })}
            />
            <PartsFields {...fields} />
            <OpeningThere
              {...fields}
              refused={refused}
              purpose={valueOf(common, "purpose")}
            />
          </>
        )}
      </Rows>
    </>
  );
}

/** Any currency or asset that has no row yet. A choice alone does nothing: the arrow keys change it on the way. */
function Adder({
  choices,
  assets,
  shown,
  values,
  change,
  readOnly,
  onAdd,
}: Pick<Shown, "choices" | "assets"> & {
  shown: readonly BalanceRow[];
  values: Values;
  change: Fields["change"];
  readOnly: boolean;
  onAdd: (target: Target, next?: Values) => void;
}) {
  const select = useRef<HTMLSelectElement>(null);
  const has = new Set(shown.map(({ key }) => key));
  const startRegistration = useAssetRegistration({
    values,
    change,
    readOnly,
    select: (assetId, target, next) => {
      if (
        target === "balance" &&
        !has.has(`asset ${assetId}`) &&
        assets.some(({ id }) => id === assetId)
      )
        onAdd({ assetId }, next);
      else change(next);
    },
  });
  const unshown = ({ code }: { code: string }) => !has.has(`currency ${code}`);
  const add = () => {
    const chosen = select.current;
    if (chosen === null || chosen.value === "") return;
    const { value } = chosen;
    chosen.value = "";
    onAdd(
      assets.some(({ id }) => id === value)
        ? { assetId: value }
        : { currency: value },
    );
  };
  return (
    <div className={styles.adder}>
      <SelectField
        ref={select}
        label={text("balance.add_label")}
        defaultValue=""
      >
        <option value="">{text("balance.add_choose")}</option>
        <CurrencyOptions
          own={choices.own.filter(unshown)}
          others={choices.others.filter(unshown)}
        />
        <optgroup label={text("balance.add_assets")}>
          {assets
            .filter(({ id }) => !has.has(`asset ${id}`))
            .map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
        </optgroup>
      </SelectField>
      <div>
        <Button onClick={add}>{text("balance.add_button")}</Button>
      </div>
      <AssetRegistration value={startRegistration}>
        <RegisterAsset target="balance" readOnly={readOnly} />
      </AssetRegistration>
    </div>
  );
}
