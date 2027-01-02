// Adding an operation by hand. One form with one draft and one key for every kind: the address says only which kind is
// chosen when it opens.

import { href, useLocation } from "react-router";

import { notFound, pageFailure } from "../.server/api/page-failure";
import { currencies } from "../.server/api/reference";
import { operationEntryOf } from "../.server/screens/operation-entry";
import { LinkButton } from "../components/button";
import { Choice } from "../components/choice";
import { Page } from "../components/page";
import { callerContext, viewContext } from "../context";
import { otherPerson } from "../forms/answer";
import {
  AssetRegistration,
  useAssetRegistration,
} from "../forms/asset-selection";
import { feeFieldOrigin, feeKeys } from "../forms/FeeRows";
import { type Fields, Form } from "../forms/form";
import { lotFieldOrigin, syncLots } from "../forms/LotRows";
import { cashIn } from "../forms/operations/cash";
import { chargeLabels, syncRelatedOperation } from "../forms/operations/charge";
import { fxLabels, syncFxCreditDay } from "../forms/operations/fx";
import { HeldBefore } from "../forms/operations/held-before";
import {
  incomeFieldOrigin,
  incomeLabels,
  incomeAssetFields,
  sameIncomeRowCounts,
} from "../forms/operations/income";
import {
  type Entry,
  type Kind,
  KINDS,
  kindOf,
} from "../forms/operations/kinds";
import { buyLabels, sellLabels } from "../forms/operations/trade";
import { transferLabels } from "../forms/operations/transfer";
import { readSubmission } from "../forms/submission";
import { areSame, valueOf, type Values } from "../forms/values";
import { text } from "../text/text";
import { entryPath, searchOf, shownDay, viewPath } from "../view/view";
import type { Route } from "./+types/operation.new";
import styles from "./operation.new.module.css";
import { sendOperation } from "./send-operation.server";
import { wayBack } from "./send.server";

/** `null` if the address names a day that no calendar has. Then the ledger isn't asked for anything. */
export async function loader({
  request,
  url,
  params: { type },
  context,
}: Route.LoaderArgs) {
  const kind = kindOf(type);
  if (kind === null) throw notFound();
  const day = shownDay(context.get(viewContext));
  if (day === null) return null;
  const { api, person } = context.get(callerContext);
  try {
    const { entry, initial } = await operationEntryOf(
      api,
      url.searchParams,
      day,
      await currencies(api),
      request.signal,
    );
    return {
      person: person.id,
      back: wayBack(
        url.searchParams,
        "/operations/new/:type",
        href("/operations"),
      ),
      entry,
      initial: forKind({ type: kind.type, ...initial }, cashIn, kind, entry),
    };
  } catch (error) {
    throw pageFailure(error);
  }
}

export async function action({ request, url, context }: Route.ActionArgs) {
  const { api, person } = context.get(callerContext);
  const submission = readSubmission(await request.formData());
  if (submission.person !== person.id) return otherPerson(submission.id);
  return sendOperation(api, {
    submission,
    search: url.searchParams,
    signal: request.signal,
  });
}

export const meta: Route.MetaFunction = () => [
  { title: text("page.title", { page: text("entry.title") }) },
];

export default function AddOperation({ loaderData }: Route.ComponentProps) {
  return (
    <Page title={text("entry.title")}>
      {loaderData === null ? (
        <p>{text("assets.no_day")}</p>
      ) : loaderData.entry.accounts.length === 0 ? (
        <NoAccount />
      ) : (
        <Adding {...loaderData} />
      )}
    </Page>
  );
}

function NoAccount() {
  const here = useLocation();
  return (
    <>
      <p>{text("entry.no_account")}</p>
      <div>
        <LinkButton
          to={viewPath(entryPath(href("/accounts/new"), here), searchOf(here))}
        >
          {text("accounts.add")}
        </LinkButton>
      </div>
    </>
  );
}

const AMOUNTS = [...new Set(KINDS.flatMap(({ amounts }) => amounts))];
const SIGNED_AMOUNTS = [
  ...new Set(KINDS.flatMap(({ signedAmounts }) => signedAmounts ?? [])),
];

/** The kind is a value of the form. What a draft has may be none that is offered. */
const kindIn = (values: Values) => kindOf(valueOf(values, "type")) ?? cashIn;

function operationFieldOrigin(
  name: string,
  values: Values,
  before: Values,
): string | null {
  const fromFee = feeFieldOrigin(name, values, before);
  if (fromFee !== name) return fromFee;
  const fromLot = lotFieldOrigin(name, values, before);
  if (fromLot !== name) return fromLot;
  return incomeFieldOrigin(name, values, before);
}

function sameOperation(one: Values, other: Values): boolean {
  const kind = kindIn(one);
  if (kind.type !== kindIn(other).type) return false;
  // An empty fee or disclosed row still changes the request's list. A row's draft identity does not.
  if (
    (kind.type === "transfer" ||
      kind.type === "fx" ||
      kind.type === "buy" ||
      kind.type === "sell") &&
    feeKeys(one).length !== feeKeys(other).length
  )
    return false;
  if (
    (kind.type === "interest" || kind.type === "dividend") &&
    !sameIncomeRowCounts(one, other)
  )
    return false;
  return areSame(
    kind.submitted(one),
    kind.submitted(other),
    kind.amounts,
    kind.signedAmounts,
  );
}

/** Carry the date, account and chosen asset across kinds even where the API gives their fields other names. */
function forKind(
  values: Values,
  before: Kind,
  after: Kind,
  entry: Entry,
): Values {
  let next: Values = {
    ...values,
    type: after.type,
    [after.account]: valueOf(values, before.account),
    [after.day]: valueOf(values, before.day),
  };
  if (before.type === "transfer" && after.type !== "transfer") {
    const asset = entry.assets.find(
      ({ id }) => id === valueOf(values, "asset_id"),
    );
    next = asset?.isCurrency
      ? { ...next, currency: asset.name, asset_id: "" }
      : { ...next, currency: "" };
  }
  if (after.type === "fx") {
    next = syncFxCreditDay(next);
    if (before.type !== "fx") {
      const currency = valueOf(next, "currency");
      if (currency && valueOf(next, "debit.currency") === "")
        next = { ...next, "debit.currency": currency };
    }
  }
  if (before.type !== "transfer" && after.type === "transfer") {
    const keepAsset =
      (before.type === "buy" || before.type === "sell") &&
      valueOf(next, "asset_id") !== "";
    if (!keepAsset) {
      const currency = valueOf(next, "currency");
      if (currency) {
        const asset = entry.assets.find(
          ({ name, isCurrency }) => isCurrency && name === currency,
        );
        next = { ...next, asset_id: asset?.id ?? "" };
      }
    }
  }
  if (after.type === "buy" || after.type === "sell") {
    const chosenAsset = entry.assets.find(
      ({ id }) => id === valueOf(next, "asset_id"),
    );
    if (chosenAsset?.isCurrency) next = { ...next, asset_id: "" };
    if (after.type === "buy") {
      const currency = valueOf(next, "currency");
      if (currency !== "") {
        next = {
          ...next,
          ...(valueOf(next, "trade_currency") === "" && {
            trade_currency: currency,
          }),
          currency: "",
        };
      }
    }
    if (after.type === "sell" && valueOf(next, "currency") === "") {
      const tradeCurrency = valueOf(next, "trade_currency");
      if (tradeCurrency !== "") next = { ...next, currency: tradeCurrency };
    }
  }
  if (
    after.type === "cash_in" ||
    after.type === "cash_out" ||
    after.type === "interest" ||
    after.type === "dividend" ||
    after.type === "fee" ||
    after.type === "tax_withheld"
  ) {
    if (valueOf(next, "asset_id") !== "") next = { ...next, currency: "" };
  }
  if (after.type === "sell" || after.type === "transfer") {
    next = syncLots(
      next,
      valueOf(next, after.account),
      valueOf(next, "asset_id"),
    );
  }
  return syncRelatedOperation(next, valueOf(next, after.account));
}

type Shown = NonNullable<Route.ComponentProps["loaderData"]>;

function Adding({ person, back, entry, initial }: Shown) {
  return (
    <Form
      person={person}
      initial={initial}
      required={(_, values) => kindIn(values).required(values)}
      amounts={AMOUNTS}
      signedAmounts={SIGNED_AMOUNTS}
      amountsIn={(values) => kindIn(values).amounts}
      fieldOrigin={operationFieldOrigin}
      back={back}
      labels={{
        asset_id: text("entry.what"),
        quantity: text("entry.amount"),
      }}
      labelsIn={(values) => {
        const { type } = kindIn(values);
        if (type === "transfer") return transferLabels;
        if (type === "fx") return fxLabels;
        if (type === "buy") return buyLabels;
        if (type === "sell") return sellLabels;
        if (type === "interest" || type === "dividend") return incomeLabels;
        if (type === "fee" || type === "tax_withheld") return chargeLabels;
        return {
          account_id: text("entry.account"),
          currency: text("entry.what"),
          booked_on: text("entry.day"),
        };
      }}
      submitLabel={text("form.save")}
      sameVersion={sameOperation}
      keyed={{
        showVersion: (values) => {
          const { Sentence } = kindIn(values);
          return <Sentence values={values} entry={entry} />;
        },
        another: (values) => {
          const kind = kindIn(values);
          return ["type", kind.day, kind.account];
        },
      }}
    >
      {(fields) => <OperationFields {...fields} entry={entry} />}
    </Form>
  );
}

function OperationFields({ entry, ...fields }: Fields & { entry: Entry }) {
  const { values, field, change } = fields;
  const kind = kindIn(values);
  const { readOnly } = field("type");
  const startRegistration = useAssetRegistration({
    values,
    change,
    readOnly,
    select: (assetId, target, next) => {
      const names = assetFields(kind.type, next, target);
      if (
        names === undefined ||
        !entry.assets.some(
          ({ id, isCurrency }) => id === assetId && !isCurrency,
        )
      ) {
        change(next);
        return;
      }
      const [asset, currency] = names;
      const updated: Values = {
        ...next,
        [asset]: assetId,
        ...(currency !== undefined && { [currency]: "" }),
      };
      change(
        asset === "asset_id" &&
          (kind.type === "sell" || kind.type === "transfer")
          ? syncLots(updated, valueOf(updated, kind.account), assetId)
          : updated,
      );
    },
  });
  return (
    <div data-beside className={styles.room}>
      <div className={styles.columns}>
        <div className={styles.entry}>
          <Choice
            label={text("entry.kind")}
            name="type"
            value={kind.type}
            onChange={({ currentTarget: { value } }) => {
              const next = kindOf(value);
              if (next !== null) change(forKind(values, kind, next, entry));
            }}
            readOnly={readOnly}
            options={KINDS.map(({ type, label }) => ({ value: type, label }))}
          />
          <AssetRegistration value={startRegistration}>
            <kind.Fields {...fields} entry={entry} />
          </AssetRegistration>
        </div>
        <HeldBefore
          accountId={valueOf(values, kind.account)}
          day={valueOf(values, kind.day)}
        />
      </div>
    </div>
  );
}

/** An existing control in this kind, and the currency that shares the same select. */
function assetFields(
  type: Kind["type"],
  values: Values,
  target: string,
): readonly [string, string?] | undefined {
  if (target === "asset_id" && type !== "fx")
    return type === "transfer" || type === "buy" || type === "sell"
      ? ["asset_id"]
      : ["asset_id", "currency"];
  if (
    type === "transfer" ||
    type === "fx" ||
    type === "buy" ||
    type === "sell"
  ) {
    const index = feeKeys(values).findIndex((key) => target === `fees:${key}`);
    if (index >= 0) return [`fees.${index}.asset_id`, `fees.${index}.currency`];
  }
  if (type === "dividend" || type === "interest")
    return incomeAssetFields(values, target);
}
