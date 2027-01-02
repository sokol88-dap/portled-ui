// Every basic component in every state, for a person to look at and for tests/browser/specimen.spec.ts. Only the build
// of `npm run specimen` has this route. All data is made up.

import { type ReactNode, useState } from "react";
import { Link, type MetaFunction, useSearchParams } from "react-router";

import type { Decimal } from "../amounts/amount";
import { AmountsHidden } from "../amounts/hidden";
import { Amount } from "../components/amount";
import { AmountField } from "../components/amount-field";
import { BusinessDate } from "../components/business-date";
import { Button, LinkButton } from "../components/button";
import { CheckboxField } from "../components/checkbox-field";
import { Choice } from "../components/choice";
import { DateField } from "../components/date-field";
import { Dialog } from "../components/dialog";
import { DocumentText } from "../components/document-text";
import { Evidence } from "../components/evidence";
import { FactList } from "../components/fact-list";
import { FirstDay } from "../components/first-day";
import { Frame } from "../components/frame";
import { History } from "../components/history";
import { HeldUnits, HoldingPlace } from "../components/holding";
import { HowKnown } from "../components/how-known";
import { Message } from "../components/message";
import {
  OpenedRow,
  OpeningRow,
  OperationList,
  OperationRow,
} from "../components/operation-row";
import { Page } from "../components/page";
import { PageLinks } from "../components/page-links";
import { Panel, PanelHeading } from "../components/panel";
import { RadioField } from "../components/radio-field";
import { SelectField } from "../components/select-field";
import { Shortfall } from "../components/shortfall";
import { Table } from "../components/table";
import { TextAreaField } from "../components/text-area-field";
import { TextField } from "../components/text-field";
import { Timestamp } from "../components/timestamp";
import {
  type BusinessDate as Day,
  isCalendarDate,
} from "../dates/business-date";
import type { Timestamp as Moment } from "../dates/timestamp";
import { AssetFields, AssetIdentifiers } from "../forms/asset-fields";
import { newAssetFields, withIdentifiers } from "../forms/asset-values";
import { Bound, nothing, Refusal } from "../forms/form";
import { LotRowsView } from "../forms/LotRows";
import { HeldFigures } from "../forms/operations/held-before";
import { TransferFields } from "../forms/operations/transfer";
import { SignOutButton } from "../forms/sign-out-button";
import { Caption, caption } from "../text/specimen";
import styles from "./specimen.module.css";

// These stand in for the API's answers, whose generated types have the brands.
const amount = (written: string) => written as Decimal;
const UPLOADED = "2026-12-22T21:15:30.123456Z" as Moment;

const SENT = day("2026-10-02");
const FIRST = day("2026-10-01");
const CHOSEN = day("2026-10-31");
const EARLIER = day("2026-09-30");

const LONG_NAME = caption("specimen.long_name");
const LONG_AMOUNT = amount("12345678901234567890.123456789012345678");
const ONE_WORD = "x".repeat(200);

const EXCERPT = `14.10  Dividend EXCO
       gross 1200.00  tax 156.00
       net                1 044.00`;

function day(written: string): Day {
  if (!isCalendarDate(written)) throw new Error("The calendar has no such day");
  return written;
}

/** Its other states depend on the address and the clock, and are in tests/browser/frame.spec.ts. */
const FRAME = {
  name: LONG_NAME,
  view: {
    today: SENT,
    on: CHOSEN,
    in: "GEL",
    refused: { on: false, in: false },
  },
  currencies: {
    display: "USD",
    own: [
      { code: "GEL", name: LONG_NAME },
      { code: "USD", name: null },
    ],
    others: [{ code: "XAU", name: caption("specimen.gold") }],
  },
};

/** Has nothing to say. With it a navigation asks the server, and fails if there is no answer. */
export function loader() {
  return null;
}

export const meta: MetaFunction = () => [{ title: caption("specimen.title") }];

export default function Specimen() {
  const [query] = useSearchParams();
  // The way to see the general error page.
  if (query.has("broken")) throw new Error("The balance is 1234.56 GEL");
  const hidden = query.get("amounts") === "hidden";
  return (
    <AmountsHidden value={hidden}>
      <Frame
        data={{ ...FRAME, amountsHidden: hidden }}
        signOut={<SignOutButton />}
      >
        <Page
          title={caption("specimen.title")}
          panel={query.has("panel") ? <Beside /> : null}
        >
          <div>
            <LinkButton to={hidden ? "/specimen" : "/specimen?amounts=hidden"}>
              {caption(hidden ? "specimen.show" : "specimen.hide")}
            </LinkButton>
          </div>
          <Buttons />
          <Fields />
          <Section title={caption("fields.transfer_heading")}>
            <TransferExample />
          </Section>
          <Section title={caption("fields.lots_heading")}>
            <LotsExample />
          </Section>
          <CatalogExamples />
          <Messages />
          <Holdings />
          <Groups />
          <Amounts />
          <Known />
          <Held />
          <Operations />
          <Shortfalls />
          <Section title={caption("held.heading")}>
            <DayBefore />
          </Section>
          <Section title={caption("first_day.heading")}>
            <Guide />
          </Section>
          <Section title={caption("facts.heading")}>
            <Facts />
          </Section>
          <Section title={caption("evidence.heading")}>
            <Excerpts />
          </Section>
          <Section title={caption("history.heading")}>
            <Versions />
          </Section>
          <Section title={caption("document.heading")}>
            <DocumentText>{EXCERPT}</DocumentText>
            <DocumentText>{"x".repeat(4000)}</DocumentText>
            <DocumentText>{""}</DocumentText>
          </Section>
        </Page>
      </Frame>
    </AmountsHidden>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={styles.section}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

function Buttons() {
  const link = (
    <Link to="/specimen?broken">{caption("buttons.sentence_link")}</Link>
  );
  return (
    <Section title={caption("buttons.heading")}>
      <div className={styles.row}>
        <Button primary>{caption("buttons.primary")}</Button>
        <Button>{caption("buttons.plain")}</Button>
        <Button disabled>{caption("buttons.disabled")}</Button>
        <Button primary disabled>
          {caption("buttons.disabled")}
        </Button>
        <LinkButton to="/">{caption("buttons.link")}</LinkButton>
        <Button>{LONG_NAME}</Button>
        <LinkButton to="/">{LONG_NAME}</LinkButton>
        <SignOutButton />
      </div>
      <p>
        <Caption id="buttons.sentence" values={{ link }} />
      </p>
    </Section>
  );
}

function CatalogExamples() {
  const identifiers = [
    { scheme: "isin", value: "US0000000002" },
    { scheme: "ticker", value: LONG_NAME, exchange: LONG_NAME },
    { scheme: "contract", value: LONG_NAME, network: LONG_NAME },
  ] as const;
  const [values, change] = useState(() =>
    withIdentifiers(
      { ...newAssetFields, name: LONG_NAME, class: "security" },
      identifiers.map((item, index) => ({
        key: String(index),
        exchange: "",
        network: "",
        ...item,
      })),
    ),
  );
  return (
    <Section title={caption("fields.asset_heading")}>
      <AssetIdentifiers identifiers={[...identifiers]} />
      <Bound
        values={values}
        change={change}
        refusalOf={() => null}
        readOnly={false}
      >
        {(fields) => <AssetFields {...fields} />}
      </Bound>
    </Section>
  );
}

function TransferExample() {
  const values = {
    from_account_id: "current",
    to_account_id: "wallet",
    asset_id: "asset",
    sent_on: SENT,
    _receipt: "another",
    received_on: CHOSEN,
    "fees.0._row": "example",
    "fees.0.account_id": "wallet",
    "fees.0.asset_id": "asset",
    "fees.0.booked_on": FIRST,
  };
  return (
    <Bound
      values={values}
      change={nothing}
      refusalOf={(name) =>
        name === "fees.0.quantity"
          ? caption("fields.transfer_fee_refusal")
          : null
      }
      readOnly
    >
      {(fields) => (
        <div className={styles.fields}>
          <TransferFields
            {...fields}
            entry={{
              accounts: [
                { id: "current", place: { account: LONG_NAME } },
                {
                  id: "wallet",
                  place: { account: caption("fields.account_wallet") },
                },
              ],
              assets: [
                {
                  id: "asset",
                  name: LONG_NAME,
                  isCurrency: false,
                  minorUnits: null,
                },
              ],
              currencies: FRAME.currencies,
              minorUnits: {},
            }}
          />
        </div>
      )}
    </Bound>
  );
}

function LotsExample() {
  const [values, change] = useState<Record<string, string>>({
    "lots.0.lot_id": "0193a6d0-0000-7000-8000-000000000701",
    "lots.0.quantity": "5",
  });
  return (
    <Bound
      values={values}
      change={change}
      refusalOf={(name) =>
        name === "lots.0.quantity" ? caption("fields.lots_refusal") : null
      }
      readOnly={false}
    >
      {(fields) => (
        <div className={styles.fields}>
          <LotRowsView
            {...fields}
            accountId="current"
            assetId="asset"
            loaded={{
              unit: LONG_NAME,
              minorUnits: null,
              hasMore: false,
              items: [
                {
                  id: "0193a6d0-0000-7000-8000-000000000701",
                  acquiredOn: FIRST,
                  quantity: amount("5"),
                  costStatus: "known",
                  attributableCost: amount("1000.00"),
                  costCurrency: "USD",
                  costMinorUnits: 2,
                },
                {
                  id: "0193a6d0-0000-7000-8000-000000000702",
                  acquiredOn: SENT,
                  quantity: amount("5"),
                  costStatus: "unknown",
                  attributableCost: null,
                  costCurrency: null,
                  costMinorUnits: null,
                },
                {
                  id: "0193a6d0-0000-7000-8000-000000000703",
                  acquiredOn: CHOSEN,
                  quantity: amount("5"),
                  costStatus: "partial",
                  attributableCost: amount("748.15"),
                  costCurrency: "GEL",
                  costMinorUnits: 2,
                },
              ],
            }}
          />
        </div>
      )}
    </Bound>
  );
}

function Fields() {
  const accounts = (
    <>
      <option value="">{caption("fields.none")}</option>
      <optgroup label={caption("fields.group_georgia")}>
        <option value="current">{caption("fields.account_current")}</option>
        <option value="deposit">{caption("fields.account_deposit")}</option>
      </optgroup>
      <optgroup label={caption("fields.group_wallets")}>
        <option value="wallet">{caption("fields.account_wallet")}</option>
      </optgroup>
    </>
  );
  return (
    <Section title={caption("fields.heading")}>
      <Choice
        label={caption("choice.label")}
        name="group"
        defaultValue="country"
        options={[
          { value: "country", label: caption("choice.country") },
          { value: "institution", label: caption("choice.institution") },
          { value: "kind", label: caption("choice.kind") },
          { value: "currency", label: caption("choice.currency") },
        ]}
      />
      <Choice
        label={LONG_NAME}
        name="long"
        defaultValue="long"
        options={[
          { value: "long", label: LONG_NAME },
          { value: "kind", label: caption("choice.kind") },
        ]}
      />
      <Chosen />
      <Choice
        label={caption("choice.locked")}
        name="locked"
        value="institution"
        onChange={() => undefined}
        readOnly
        options={[
          { value: "country", label: caption("choice.country") },
          { value: "institution", label: caption("choice.institution") },
        ]}
      />
      <div className={styles.fields}>
        <TextField
          label={caption("fields.name")}
          hint={caption("fields.name_hint")}
        />
        <TextField
          label={caption("fields.name_refused")}
          defaultValue={caption("fields.account_current")}
          refusal={caption("fields.name_refusal")}
        />
        <SelectField label={caption("fields.account")} defaultValue="deposit">
          {accounts}
        </SelectField>
        <SelectField
          label={caption("fields.account_refused")}
          refusal={caption("fields.account_refusal")}
        >
          {accounts}
        </SelectField>
        <DateField
          label={caption("fields.date")}
          hint={caption("fields.date_hint")}
          defaultValue={CHOSEN}
        />
        <DateField
          label={caption("fields.date_refused")}
          defaultValue={FIRST}
          refusal={
            <Caption
              id="fields.date_refusal"
              values={{ day: <BusinessDate date={SENT} /> }}
            />
          }
        />
        <AmountField
          label={caption("fields.amount")}
          hint={caption("fields.amount_hint")}
        />
        <AmountField
          label={caption("fields.amount_refused")}
          hint={caption("fields.amount_hint")}
          defaultValue={caption("fields.amount_typed")}
          refusal={
            <Caption
              id="fields.amount_refusal"
              values={{
                held: <Amount amount={amount("1000.000")} minorUnits={2} />,
                day: <BusinessDate date={FIRST} />,
              }}
            />
          }
        />
        <AmountField
          label={caption("fields.rate")}
          before={caption("fields.rate_before")}
          after={caption("fields.rate_after")}
        />
        <AmountField
          label={caption("fields.rate_long")}
          before={LONG_NAME}
          after={LONG_NAME}
          refusal={LONG_NAME}
        />
        <AmountField
          label={caption("fields.locked")}
          defaultValue={caption("fields.locked_value")}
          readOnly
        />
        <SelectField label={caption("fields.locked_choice")} readOnly>
          {accounts}
        </SelectField>
        <TextField
          label={caption("fields.disabled")}
          defaultValue={caption("fields.disabled_value")}
          disabled
        />
        <TextField
          label={LONG_NAME}
          hint={LONG_NAME}
          defaultValue={LONG_NAME}
          refusal={LONG_NAME}
        />
        <TextAreaField
          label={caption("fields.lines")}
          hint={caption("fields.lines_hint")}
          defaultValue={caption("fields.lines_value")}
        />
        <TextAreaField
          label={caption("fields.lines_refused")}
          refusal={caption("fields.lines_refusal")}
        />
        <TextAreaField
          label={caption("fields.lines_locked")}
          defaultValue={caption("fields.lines_value")}
          readOnly
        />
        <TextAreaField
          // Not the long name, by which the tests find the field of one line above.
          label={ONE_WORD}
          hint={LONG_NAME}
          defaultValue={ONE_WORD}
          refusal={ONE_WORD}
        />
        <CheckboxField
          label={caption("fields.switch")}
          hint={caption("fields.switch_hint")}
        />
        <CheckboxField
          label={caption("fields.switch_refused")}
          defaultChecked
          refusal={caption("fields.switch_refusal")}
        />
        <CheckboxField
          label={caption("fields.switch_locked")}
          checked
          readOnly
        />
        <CheckboxField label={caption("fields.switch_disabled")} disabled />
        <CheckboxField label={LONG_NAME} hint={LONG_NAME} refusal={LONG_NAME} />
        <Radios />
      </div>
    </Section>
  );
}

/** One with nothing chosen and a refusal, one that takes no choice now, and one with names of any length. */
function Radios() {
  const [chosen, setChosen] = useState("");
  const options = [
    {
      value: "opening",
      label: caption("radios.first"),
      hint: caption("radios.first_hint"),
    },
    {
      value: "statement",
      label: caption("radios.second"),
      hint: caption("radios.second_hint"),
    },
  ];
  return (
    <>
      <RadioField
        label={caption("radios.label")}
        name="radios"
        options={options}
        value={chosen}
        onChange={({ currentTarget }) => {
          setChosen(currentTarget.value);
        }}
        refusal={chosen === "" && caption("radios.refusal")}
      />
      <RadioField
        label={caption("radios.locked")}
        name="radios-locked"
        options={options}
        value="statement"
        onChange={() => undefined}
        readOnly
      />
      <RadioField
        // Not the long name, by which the tests find the Choice above.
        label={ONE_WORD}
        name="radios-long"
        options={[{ value: "long", label: ONE_WORD, hint: LONG_NAME }]}
        value="long"
        onChange={() => undefined}
        refusal={ONE_WORD}
      />
    </>
  );
}

/** A choice that a form keeps, as `<Form>` of app/forms/ does. */
function Chosen() {
  const [value, setValue] = useState("country");
  return (
    <Choice
      label={caption("choice.controlled")}
      name="chosen"
      value={value}
      onChange={({ currentTarget }) => {
        setValue(currentTarget.value);
      }}
      options={[
        { value: "country", label: caption("choice.country") },
        { value: "kind", label: caption("choice.kind") },
      ]}
    />
  );
}

/** What a change would leave too little of, also in the blocked part, and with names of any length. */
function Shortfalls() {
  return (
    <Section title={caption("shortfall.heading")}>
      <Shortfall
        accountId={SOME_ID}
        quantity={amount("5")}
        on={EARLIER}
        place={{
          institution: caption("fields.disabled_value"),
          account: caption("table.fund"),
        }}
        unit={{ name: "GEL", minorUnits: 2 }}
        bucket="available"
      />
      <Shortfall
        accountId={SOME_ID}
        quantity={amount("5")}
        on={EARLIER}
        place={{ institution: LONG_NAME, account: LONG_NAME }}
        unit={{ name: LONG_NAME, minorUnits: 2 }}
        bucket="blocked"
      />
    </Section>
  );
}

/** What an account held the day before an entry, with nothing held there, and with a ledger that can't say it. */
function DayBefore() {
  return (
    <>
      <HeldFigures
        there={{
          before: EARLIER,
          held: [
            {
              assetId: "gel",
              unit: GEL,
              quantity: amount("2020"),
              history: "anchored",
              observedOn: null,
            },
            {
              assetId: "long",
              unit: LONG_UNIT,
              quantity: null,
              history: "before_first_anchor",
              observedOn: null,
            },
          ],
        }}
      />
      <HeldFigures there={{ before: FIRST, held: [] }} />
      <HeldFigures there={null} />
    </>
  );
}

/** With something done, and an account that still lacks its balance, also with names of any length. */
function Guide() {
  return (
    <FirstDay
      currency="USD"
      keptAt={[
        { id: "bank", name: caption("fields.disabled_value") },
        { id: "long", name: LONG_NAME },
      ]}
      accounts={[{ id: "long", place: { account: ONE_WORD } }]}
    />
  );
}

function Messages() {
  const [saved, setSaved] = useState(false);
  const [asking, setAsking] = useState(false);
  const close = () => {
    setAsking(false);
  };
  return (
    <Section title={caption("messages.heading")}>
      <Message tone="note">
        <Caption
          id="messages.note"
          values={{
            amount: <Amount amount={amount("3400.000")} minorUnits={2} />,
          }}
        />
      </Message>
      <Message tone="error">{caption("messages.error")}</Message>
      <Message tone="error">
        <Refusal
          reason="validation_error"
          retryAfter="30"
          others={[
            { path: "currency", reason: "unknown_currency" },
            { path: "somewhere", reason: "missing" },
          ]}
          labels={{ currency: LONG_NAME }}
        />
      </Message>
      <div className={styles.row}>
        <Button
          onClick={() => {
            setSaved(true);
          }}
        >
          {caption("messages.save")}
        </Button>
        <Button
          onClick={() => {
            setAsking(true);
          }}
        >
          {caption("dialog.open")}
        </Button>
      </div>
      <Message tone="note">{saved && caption("messages.saved")}</Message>
      <Dialog title={caption("dialog.title")} open={asking} onClose={close}>
        <p>
          <Caption
            id="dialog.meaning"
            values={{
              amount: <Amount amount={amount("2000.000")} minorUnits={2} />,
              day: <BusinessDate date={SENT} />,
            }}
          />
        </p>
        <p>{LONG_NAME}</p>
        <TextField label={caption("dialog.reason")} />
        <div className={styles.row}>
          <Button primary onClick={close}>
            {caption("dialog.confirm")}
          </Button>
          <Button onClick={close}>{caption("dialog.cancel")}</Button>
        </div>
      </Dialog>
    </Section>
  );
}

function Holdings() {
  return (
    <Table
      caption={
        <Caption
          id="table.caption"
          values={{ day: <BusinessDate date={CHOSEN} /> }}
        />
      }
      columns={[
        { label: caption("table.holding") },
        { label: caption("table.statement") },
        { label: caption("table.note") },
        { label: caption("table.held"), number: true },
        { label: caption("table.value"), number: true },
      ]}
      rows={[
        {
          id: "deposit",
          cells: [
            caption("fields.account_deposit"),
            <BusinessDate key="statement" date={CHOSEN} />,
            <Caption
              key="note"
              id="table.note_difference"
              values={{
                amount: <Amount amount={amount("0.500000000000000001")} />,
              }}
            />,
            <Amount key="held" amount={amount("2020.000")} minorUnits={2} />,
            <Amount key="value" amount={amount("748.15")} />,
          ],
        },
        {
          id: "fund",
          cells: [
            caption("table.fund"),
            caption("table.none"),
            caption("table.none"),
            <Amount key="held" amount={amount("78000.000")} minorUnits={2} />,
            <Amount key="value" amount={amount("866.67")} />,
          ],
        },
        {
          id: "long",
          cells: [
            LONG_NAME,
            LONG_NAME,
            caption("table.none"),
            <Amount key="held" amount={LONG_AMOUNT} />,
            <Amount key="value" amount={LONG_AMOUNT} />,
          ],
        },
      ]}
    />
  );
}

function Groups() {
  return (
    <Table
      caption={caption("table.grouped")}
      columns={[
        { label: caption("table.holding") },
        { label: caption("table.held"), number: true },
        { label: caption("table.value"), number: true },
        { label: caption("table.note") },
      ]}
      groups={[
        {
          id: "georgia",
          name: caption("fields.group_georgia"),
          cells: [
            null,
            <Amount key="total" amount={amount("748.15")} minorUnits={2} />,
            null,
          ],
          rows: [
            {
              id: "deposit",
              cells: [
                caption("fields.account_deposit"),
                <Amount
                  key="held"
                  amount={amount("2020.000")}
                  minorUnits={2}
                />,
                <Amount key="value" amount={amount("748.15")} minorUnits={2} />,
                caption("table.none"),
              ],
            },
          ],
        },
        {
          id: "closed",
          name: LONG_NAME,
          cells: [null, caption("table.none"), LONG_NAME],
          rows: [],
        },
      ]}
    />
  );
}

function Amounts() {
  return (
    <Section title={caption("amounts.heading")}>
      <p>
        {caption("amounts.minor_units")}{" "}
        <Amount amount={amount("2020.000000000000000000")} minorUnits={2} />
      </p>
      <p>
        {caption("amounts.unknown_units")}{" "}
        <Amount amount={amount("0.500000000000000001")} minorUnits={null} />
      </p>
      <p>
        {caption("amounts.negative")}{" "}
        <Amount amount={amount("-2000.000000000000000000")} minorUnits={2} />
      </p>
      <p>
        {caption("amounts.zero")}{" "}
        <Amount amount={amount("-0.000000000000000000")} minorUnits={2} />
      </p>
      <p>
        {caption("amounts.signed")}{" "}
        <Amount
          amount={amount("2020.000000000000000000")}
          minorUnits={2}
          signed
        />
      </p>
      <p>
        {caption("amounts.long")} <Amount amount={LONG_AMOUNT} />
      </p>
      <p>
        {caption("amounts.day")} <BusinessDate date={CHOSEN} />
      </p>
      <p>
        {caption("amounts.moment")} <Timestamp moment={UPLOADED} />
      </p>
    </Section>
  );
}

/** What a statement says, and how the ledger compares with it on the day of the statement. */
const statement = (
  observedOn: Day,
  stated: string,
  calculated: string | null,
  difference: string | null,
) => ({
  observedOn,
  stated: amount(stated),
  calculated: calculated === null ? null : amount(calculated),
  difference: difference === null ? null : amount(difference),
});

function Known() {
  const states = [
    ["anchored", CHOSEN, null],
    ["anchored", null, null],
    ["anchored", EARLIER, null],
    ["anchored", null, statement(CHOSEN, "5", "5", "0")],
    ["anchored", null, statement(EARLIER, "5", "5", "0")],
    ["anchored", null, statement(CHOSEN, "5", "0", "5")],
    ["anchored", null, statement(EARLIER, "5", "0", "5")],
    ["anchored", null, statement(EARLIER, "5", null, null)],
    ["unanchored", null, null],
    ["unanchored", null, statement(CHOSEN, "5", "5", "0")],
    ["before_first_anchor", null, null],
    ["before_first_anchor", null, statement(EARLIER, "5", null, null)],
    // What a newer ledger may say.
    ["estimated", null, null],
  ] as const;
  return (
    <Section title={caption("known.heading")}>
      <ul>
        {states.map(([history, observedOn, compared], index) => (
          <li key={`${index} ${history}`}>
            <HowKnown
              history={history}
              observedOn={observedOn}
              statement={compared}
              on={CHOSEN}
              minorUnits={2}
            />
          </li>
        ))}
      </ul>
      {/* Where nobody has asked whether a statement matches. */}
      <HowKnown
        history="anchored"
        observedOn={null}
        on={CHOSEN}
        minorUnits={2}
      />
    </Section>
  );
}

const SOME_ID = "0193a6d0-0000-7000-8000-000000000001";
const GEL = { name: "GEL", minorUnits: 2 };
const LONG_UNIT = { name: LONG_NAME, minorUnits: null };

function Held() {
  const deposit = {
    institution: caption("fields.disabled_value"),
    account: caption("table.fund"),
  };
  const long = { institution: LONG_NAME, account: LONG_NAME };
  const states = [
    { place: deposit, quantity: amount("2020"), unit: GEL },
    {
      place: { from: deposit, to: long, sentOn: SENT },
      quantity: LONG_AMOUNT,
      unit: LONG_UNIT,
    },
    { place: long, quantity: null, unit: LONG_UNIT },
  ];
  return (
    <Section title={caption("holdings.heading")}>
      {states.map(({ place, quantity, unit }, index) => (
        <div key={index}>
          <p>
            <HoldingPlace place={place} />
          </p>
          <p>
            <HeldUnits quantity={quantity} unit={unit} />
          </p>
        </div>
      ))}
    </Section>
  );
}

/** What an operation moves at the account. */
const moved = (
  id: number,
  role: string,
  quantity: string,
  { unit = GEL, bucket = "available", on = null }: Partial<Moved> = {},
) => ({ id, role, quantity: amount(quantity), unit, bucket, on });
interface Moved {
  unit: { name: string; minorUnits: number | null };
  bucket: string;
  on: Day | null;
}

function Operations() {
  const deposit = {
    institution: caption("fields.disabled_value"),
    account: caption("table.fund"),
  };
  const nothing = {
    id: SOME_ID,
    isVoided: false,
    legs: [],
    others: [],
    onTheWayTo: null,
  };
  return (
    <Section title={caption("operations.heading")}>
      <OperationList label={caption("operations.heading")}>
        <OpeningRow
          on={CHOSEN}
          unit={GEL}
          quantity={amount("2020")}
          source={caption("operations.source")}
        />
        <OperationRow
          {...nothing}
          on={CHOSEN}
          type="buy"
          legs={[
            moved(1, "payment", "-1000", { on: SENT }),
            moved(2, "fee", "-5", { on: SENT }),
          ]}
          others={[{ id: "deposit", place: deposit, side: "with" }]}
        />
        <OperationRow
          {...nothing}
          on={SENT}
          type="transfer"
          legs={[moved(1, "transfer_out", "-2000")]}
          others={[{ id: "deposit", place: deposit, side: "to" }]}
        />
        <OperationRow
          {...nothing}
          on={SENT}
          type="transfer"
          legs={[moved(1, "transfer_in", "2000")]}
          others={[
            { id: "deposit", place: { account: null }, side: "from" },
            { id: "long", place: { account: LONG_NAME }, side: "with" },
          ]}
        />
        <OperationRow
          {...nothing}
          on={SENT}
          type="transfer"
          legs={[moved(1, "transfer_out", "-2000")]}
          onTheWayTo={deposit}
        />
        <OperationRow
          {...nothing}
          on={SENT}
          type="transfer"
          legs={[moved(1, "transfer_out", "-2000")]}
          onTheWayTo="unnamed"
        />
        <OperationRow
          {...nothing}
          on={SENT}
          type="restrict"
          legs={[
            moved(1, "restrict", "-5"),
            moved(2, "restrict", "5", { bucket: "blocked" }),
          ]}
        />
        {/* What the day of a leg means for the amount above the list, and in a list of several accounts its place. */}
        <OperationRow
          {...nothing}
          on={FIRST}
          type="transfer"
          legs={[
            {
              ...moved(1, "transfer_in", "5", { on: CHOSEN }),
              counts: "not_yet",
            },
            {
              ...moved(2, "transfer_in", "5", { on: SENT }),
              counts: "after_start",
              place: deposit,
            },
          ]}
        />
        <OperationRow {...nothing} on={FIRST} type="cash_in" isVoided />
        {/* What a newer ledger may say. */}
        <OperationRow
          {...nothing}
          on={FIRST}
          type="split"
          legs={[moved(1, "split", "5", { bucket: "lent" })]}
        />
        <OperationRow
          {...nothing}
          on={FIRST}
          type="interest"
          legs={[
            moved(1, "interest", "0.500000000000000001", { unit: LONG_UNIT }),
            moved(2, "interest", LONG_AMOUNT, { unit: LONG_UNIT }),
          ]}
          others={[
            {
              id: "long",
              place: { institution: LONG_NAME, account: LONG_NAME },
              side: "with",
            },
          ]}
        />
        <OpeningRow
          on={EARLIER}
          unit={LONG_UNIT}
          quantity={LONG_AMOUNT}
          source={LONG_NAME}
        >
          <Evidence excerpts={[]} />
        </OpeningRow>
        <OpenedRow on={EARLIER}>
          <p>{LONG_NAME}</p>
        </OpenedRow>
      </OperationList>
      <PageLinks
        older={{ cursor: "older", before: FIRST }}
        isNewest={false}
        list="operations"
      />
    </Section>
  );
}

const RECORDED = "2026-11-01T09:05:59.123456Z" as Moment;

/** With what a record doesn't state left out, and long names. */
const FACTS = [
  {
    what: caption("facts.sent"),
    notes: [
      caption("fields.account_deposit"),
      <BusinessDate key="day" date={SENT} />,
    ],
    quantity: amount("-2000"),
    unit: GEL,
  },
  { what: caption("facts.unknown"), quantity: null, unit: null },
  {
    what: LONG_NAME,
    notes: [LONG_NAME],
    quantity: LONG_AMOUNT,
    unit: LONG_UNIT,
  },
];

function Facts() {
  return <FactList facts={FACTS} signed />;
}

function Excerpts() {
  const words = caption("evidence.words");
  // The specimen has no such route, so the links lead nowhere.
  const importId = "specimen";
  return (
    <>
      <Evidence
        excerpts={[
          { importId, text: EXCERPT, place: { page: 2 } },
          {
            importId,
            text: words,
            place: { sheet: caption("evidence.sheet"), cells: "A7:D7" },
          },
          { importId, text: words, place: { sheet: LONG_NAME, cells: null } },
          { importId, text: words, place: { cells: "A7:D7" } },
          { importId, text: words, place: { firstRow: 7, lastRow: 7 } },
          { importId, text: words, place: { firstRow: 7, lastRow: 9 } },
          { importId, text: LONG_NAME, place: null },
        ]}
      />
      <Evidence excerpts={[]} />
      <Evidence excerpts={null} />
    </>
  );
}

function Versions() {
  const version = { at: RECORDED, reason: null, type: null, facts: [] };
  return (
    <History
      revisions={[
        // What a newer ledger may say.
        { ...version, number: 4, kind: "merged", reason: LONG_NAME },
        {
          ...version,
          number: 3,
          kind: "void",
          reason: caption("history.reason"),
        },
        { ...version, number: 2, kind: "replace", facts: FACTS },
        { ...version, number: 1, kind: "original", type: "cash_in" },
      ]}
    />
  );
}

function Beside() {
  return (
    <Panel
      name={caption("panel.name")}
      title={LONG_NAME}
      close={<Link to="/specimen">{caption("panel.close")}</Link>}
    >
      <PanelHeading>{caption("facts.heading")}</PanelHeading>
      <Facts />
      <PanelHeading>{caption("evidence.heading")}</PanelHeading>
      <Excerpts />
    </Panel>
  );
}
