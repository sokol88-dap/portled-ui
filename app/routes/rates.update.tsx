// Updating all rates and prices at once. A row for each quote in use and for each missing one, and each row is a request
// of its own. What a row is about comes from the browser, so the action checks it against what the person has.

import { href } from "react-router";

import { notFound, pageFailure } from "../.server/api/page-failure";
import { currencies } from "../.server/api/reference";
import { currencyChoices } from "../.server/screens/frame";
import { byName } from "../.server/screens/names";
import { canRecord, type Found } from "../.server/screens/quote-entry";
import { ratesOn, type Summarized } from "../.server/screens/rates";
import { type Decimal, format } from "../amounts/amount";
import { Amount } from "../components/amount";
import { AmountField } from "../components/amount-field";
import { BusinessDate } from "../components/business-date";
import { CurrencyOptions } from "../components/currency-options";
import { DateField } from "../components/date-field";
import { HoldingPlace } from "../components/holding";
import { MissingReason, nameOfMissing } from "../components/missing";
import { nameOfUnit } from "../components/names";
import { Page } from "../components/page";
import { SelectField } from "../components/select-field";
import { TextField } from "../components/text-field";
import type { QuoteRequest } from "../contract/api";
import { callerContext, viewContext } from "../context";
import type { BusinessDate as Day } from "../dates/business-date";
import { otherPerson, unknown } from "../forms/answer";
import type { Fields } from "../forms/form";
import { quoteIn, WhatIsThere } from "../forms/quotes-there";
import type { Row } from "../forms/row-values";
import { Rows } from "../forms/rows";
import { readSubmission } from "../forms/submission";
import { toBody, valueOf, type Values } from "../forms/values";
import { Text, text } from "../text/text";
import { shownDay, viewPath, withKnownCurrency } from "../view/view";
import type { Route } from "./+types/rates.update";
import styles from "./rates.update.module.css";
import { foundNow, sendQuote } from "./send-quote.server";

/** The names of a quote's request, which are those of a row's version too. */
const NAMES = [
  "currency",
  "asset_id",
  "quote_currency",
  "price",
  "quoted_on",
  "source",
] as const;

/** What a row is for: the rate of a currency, or the price of an asset, which may not have a currency yet. */
type Target = (
  | { currency: string; quoteCurrency: string }
  | { assetId: string; quoteCurrency: string | null }
) & {
  /** The one in use, if the list has one. */
  last: { price: Decimal; day: Day } | null;
};

/** `null` if the address names a day that no calendar has. Then the ledger isn't asked for anything. */
export async function loader({ request, url, context }: Route.LoaderArgs) {
  const view = context.get(viewContext);
  const day = shownDay(view);
  if (day === null) return null;
  const { api, person } = context.get(callerContext);
  try {
    // Only this list knows whether the currency of the address exists, so it comes first. It is there but once a day.
    const listed = await currencies(api);
    const { in: currency } = withKnownCurrency(view, listed);
    const [summarized, choices] = await Promise.all([
      ratesOn(api, { day, currency }, listed, request.signal),
      currencyChoices(api, request.signal),
    ]);
    const { rates, total, priced } = summarized;
    return {
      person: person.id,
      day: rates.day,
      back: viewPath(href("/rates"), url.searchParams),
      into: rates.into,
      recorded: rates.recorded,
      held: rates.held,
      total,
      priced,
      targets: targetsOf(rates),
      missing: rates.missing
        .map(wording)
        .sort((one, other) => byName(nameOfMissing(one), nameOfMissing(other))),
      unknown: rates.unknown.map(({ id, place, unit }) => ({
        id,
        place,
        unit,
      })),
      choices: { own: choices.own, others: choices.others },
      minorUnits: Object.fromEntries(
        listed.map(({ code, minor_units }) => [code, minor_units]),
      ),
    };
  } catch (error) {
    throw pageFailure(error);
  }
}

/** What names it, without the holdings, which this page doesn't list. */
function wording(missing: Summarized["rates"]["missing"][number]) {
  switch (missing.kind) {
    case "rate": {
      const { kind, code, name } = missing;
      return { kind, code, name };
    }
    case "price":
      return { kind: missing.kind, name: missing.name };
    case "unclear":
      return { kind: missing.kind };
  }
}

/** Each quote in use, in its direction, and each missing one that a person can enter. */
function targetsOf({ inUse, missing }: Summarized["rates"]): Target[] {
  return [
    ...inUse.flatMap(({ entry, price, currency, day }): Target[] =>
      entry === null
        ? []
        : [{ ...entry, quoteCurrency: currency.code, last: { price, day } }],
    ),
    ...missing.flatMap(({ entry }): Target[] => {
      if (entry === null) return [];
      return "assetId" in entry
        ? [{ ...entry, quoteCurrency: null, last: null }]
        : [{ ...entry, last: null }];
    }),
  ];
}

export async function action({ request, url, context }: Route.ActionArgs) {
  const { api, person } = context.get(callerContext);
  const submission = readSubmission(await request.formData());
  const { id, version, values, marked } = submission;
  if (submission.person !== person.id) return otherPerson(id);
  const lookUp = () =>
    foundNow(
      api,
      marked.map((version) => ({
        id: version.id,
        values: requestNames(version.values),
      })),
      request.signal,
    );
  if (values === null) {
    const current = await lookUp();
    return unknown(id, current, current === null ? 503 : 200);
  }
  const sent = requestNames(values);
  return sendQuote(api, {
    id,
    version,
    // A row can name anything, so nothing is recorded before it is known to name what is the person's.
    body: async () => {
      if (!(await canRecord(api, sent, request.signal))) throw notFound(id);
      return toBody<QuoteRequest>(sent, ["price"]);
    },
    to: viewPath(href("/rates"), url.searchParams),
    fieldNames: ["price", "quote_currency", "quoted_on", "source"],
    lookUp,
  });
}

/** The values of a version by the names of the request. Any other name is left out. */
function requestNames(values: Values): Values {
  return Object.fromEntries(
    NAMES.flatMap((name) =>
      Object.hasOwn(values, name) ? [[name, valueOf(values, name)]] : [],
    ),
  );
}

export const meta: Route.MetaFunction = () => [
  { title: text("page.title", { page: text("update.title") }) },
];

export default function UpdateAll({ loaderData }: Route.ComponentProps) {
  return (
    <Page title={text("update.title")}>
      {loaderData === null ? (
        <p>{text("assets.no_day")}</p>
      ) : (
        <Update {...loaderData} data={loaderData} />
      )}
    </Page>
  );
}

type Shown = NonNullable<Route.ComponentProps["loaderData"]>;

/** A row with what its fields and its words need. */
interface QuoteRow extends Row {
  /** The priced currency's code, or the asset's name. */
  name: string;
  /** `null` as long as the currency of a price is still to choose. */
  quoteCurrency: string | null;
  /** `undefined` for a row that the list doesn't have, of which nothing is known here. */
  last?: Target["last"];
}

/** The key has what is priced, and for a rate the other currency too: an asset has one price in use, in whichever. */
function rowFor(
  target: Pick<Target, "quoteCurrency"> &
    ({ currency: string } | { assetId: string }),
  priced: Shown["priced"],
): QuoteRow {
  const { quoteCurrency } = target;
  const chosen: Values =
    quoteCurrency === null ? {} : { quote_currency: quoteCurrency };
  const isChoice = quoteCurrency === null;
  const price = {
    fields: ["price", ...(isChoice ? ["quote_currency"] : []), "source"],
    required: [
      "price",
      ...(isChoice ? ["quote_currency"] : []),
      "quoted_on",
      "source",
    ],
    quoteCurrency,
  };
  if ("currency" in target)
    return {
      ...price,
      key: `rate ${target.currency} ${quoteCurrency ?? ""}`,
      about: { currency: target.currency, ...chosen },
      name: target.currency,
    };
  return {
    ...price,
    key: `price ${target.assetId}`,
    about: { asset_id: target.assetId, ...chosen },
    name: priced[target.assetId] ?? "",
  };
}

function Update(shown: Shown & { data: object }) {
  const { person, day, back, recorded, held, priced, targets } = shown;
  const rows = targets.map((target): QuoteRow => ({
    ...rowFor(target, priced),
    last: target.last,
  }));
  /** For what was sent and is in the list no more. The browser's storage can hold anything. */
  const rowOf = (sent: Values): QuoteRow | null => {
    const currency = valueOf(sent, "currency");
    const assetId = valueOf(sent, "asset_id");
    const quoteCurrency = valueOf(sent, "quote_currency");
    if (quoteCurrency === "") return null;
    if (currency !== "") return rowFor({ currency, quoteCurrency }, priced);
    return Object.hasOwn(priced, assetId)
      ? rowFor({ assetId, quoteCurrency }, priced)
      : null;
  };
  /** A version names its currency. A row of the list has one unless it is still to choose. */
  const pricedIn = (row: QuoteRow, values: Values) => {
    const currency = row.quoteCurrency ?? valueOf(values, "quote_currency");
    const of = valueOf(values, "quote_currency") || currency;
    return {
      asset: row.name,
      currency: of,
      minorUnits: shown.minorUnits[of] ?? null,
    };
  };

  return (
    <>
      {rows.length > 0 && <p>{text("update.help")}</p>}
      <Rows<QuoteRow, Found[]>
        person={person}
        back={back}
        initial={{ quoted_on: day, source: "" }}
        rows={rows}
        order={(one, other) =>
          byWords(one.name, other.name) ||
          byWords(one.quoteCurrency ?? "", other.quoteCurrency ?? "")
        }
        rowOf={rowOf}
        amounts={["price"]}
        labels={{
          price: text("rate.worth_label"),
          currency: text("rate.currency"),
          asset_id: text("rate.asset"),
          quote_currency: text("rate.currency"),
          quoted_on: text("rate.day"),
          source: text("rate.source"),
        }}
        submitLabel={text("form.save")}
        showCurrent={(current, marked) => ({
          there: current
            .filter(({ isThere }) => isThere)
            .map(({ version }) => version),
          content: (
            <WhatIsThere
              current={current}
              marked={marked}
              pricedIn={(values) => {
                const row = rowOf(values);
                return row === null
                  ? { asset: "", currency: "", minorUnits: null }
                  : pricedIn(row, values);
              }}
            />
          ),
        })}
        common={({ field }) => (
          <>
            <DateField {...field("quoted_on")} label={text("rate.day")} />
            <TextField
              {...field("source")}
              label={text("rate.source")}
              hint={text("update.source_hint")}
            />
          </>
        )}
        title={(row) =>
          "asset_id" in row.about ? (
            <bdi>{nameOfUnit({ name: row.name || null })}</bdi>
          ) : (
            <Text
              id="update.rate_heading"
              values={{ asset: row.name, currency: row.quoteCurrency ?? "" }}
            />
          )
        }
        sentence={(row, sent) => {
          const quote = quoteIn(sent, pricedIn(row, sent));
          return quote === null ? (
            text("rate.unreadable")
          ) : (
            <Text id="rate.sentence" values={quote} />
          );
        }}
        empty={
          held ? (
            <p>
              <Text
                id="update.nothing"
                values={{ day: <BusinessDate date={day} /> }}
              />
            </p>
          ) : (
            <p>
              {recorded ? (
                <Text
                  id="assets.empty_day"
                  values={{ day: <BusinessDate date={day} /> }}
                />
              ) : (
                text("assets.empty")
              )}
            </p>
          )
        }
        after={held && <Totalled {...shown} />}
        readAt={shown.data}
      >
        {(row, fields) => (
          <RowFields
            row={row}
            day={day}
            choices={shown.choices}
            minorUnits={shown.minorUnits}
            {...fields}
          />
        )}
      </Rows>
    </>
  );
}

const { compare: byWords } = new Intl.Collator("en", { numeric: true });

/** The last one and its day stand beside the field, and never in it: a number that nobody looked up isn't saved. */
function RowFields({
  row,
  day,
  choices,
  minorUnits,
  values,
  field,
}: Fields & { row: QuoteRow; day: Day } & Pick<
    Shown,
    "choices" | "minorUnits"
  >) {
  const { name: asset, quoteCurrency, last } = row;
  const currency = quoteCurrency ?? valueOf(values, "quote_currency");
  const isPrice = "asset_id" in row.about;
  return (
    <div className={styles.quote}>
      <p className={styles.quiet}>
        {last ? (
          <Text
            id="update.last"
            values={{
              asset: <bdi>{asset}</bdi>,
              price: format(last.price, minorUnits[currency] ?? undefined),
              currency,
              day: <BusinessDate date={last.day} />,
            }}
          />
        ) : (
          last === null && (
            <Text
              id="update.none"
              values={{ day: <BusinessDate date={day} /> }}
            />
          )
        )}
      </p>
      <div className={styles.inputs}>
        <AmountField
          {...field("price")}
          label={
            quoteCurrency === null
              ? text("rate.worth_price", { asset })
              : text("rate.worth", { asset, currency: quoteCurrency })
          }
          before={<Text id="rate.gap" values={{ asset: <bdi>{asset}</bdi> }} />}
          after={quoteCurrency ?? undefined}
        />
        {quoteCurrency === null && (
          <SelectField
            {...field("quote_currency")}
            label={text("update.currency_of", { asset })}
          >
            <option value="">{text("rate.choose_currency")}</option>
            <CurrencyOptions {...choices} />
          </SelectField>
        )}
        <TextField
          {...field("source")}
          label={
            isPrice
              ? text("update.own_source_price", { asset })
              : text("update.own_source_rate", {
                  asset,
                  currency: quoteCurrency ?? "",
                })
          }
        />
      </div>
    </div>
  );
}

/** The ledger's total as it is, and what keeps it from being the whole. Nothing is worked out here. */
function Totalled({ day, into, total, missing, unknown }: Shown) {
  const values = {
    amount: <Amount amount={total.amount} minorUnits={total.minorUnits} />,
    currency: into,
  };
  return (
    <section className={styles.total} aria-labelledby="total">
      <h2 id="total">
        <Text id="update.total" values={{ day: <BusinessDate date={day} /> }} />
      </h2>
      <p>
        {total.known ? (
          <Text
            id={total.partial ? "assets.total_partial" : "assets.total"}
            values={values}
          />
        ) : (
          text("assets.total_unknown")
        )}
      </p>
      {total.partial && (
        <>
          <h3>{text("assets.missing")}</h3>
          <ul className={styles.lacks}>
            {missing.map((entry, index) => (
              <li key={index}>
                <Text
                  id="update.lacks"
                  values={{
                    name: (
                      <bdi>
                        {entry.kind === "unclear"
                          ? text("rates.unclear")
                          : (nameOfMissing(entry) ?? text("asset.unnamed"))}
                      </bdi>
                    ),
                    reason: (
                      <MissingReason missing={entry} day={day} into={into} />
                    ),
                  }}
                />
              </li>
            ))}
            {unknown.map(({ id, place, unit }) => (
              <li key={id}>
                <Text
                  id="update.lacks"
                  values={{
                    name: (
                      <>
                        <bdi>{nameOfUnit(unit)}</bdi>
                        {", "}
                        <HoldingPlace place={place} />
                      </>
                    ),
                    reason: text("unvalued.quantity"),
                  }}
                />
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
