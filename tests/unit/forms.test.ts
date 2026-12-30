// What app/forms/ does with values, without a browser: names to a request, a submission there and back, and an answer.

import { afterEach, describe, expect, test, vi } from "vitest";

import { ApiRefused } from "../../app/.server/api/results";
import type { Decimal } from "../../app/amounts/amount";
import type { FieldError, FxRequest } from "../../app/contract/api";
import {
  otherPerson,
  refused,
  unknown,
  unreachable,
} from "../../app/forms/answer";
import { formAddress, Opening } from "../../app/forms/drafts";
import { problemsIn } from "../../app/forms/form";
import { isKey, newKey } from "../../app/forms/key";
import { reasonText } from "../../app/text/codes";
import {
  readSubmission,
  type Submission,
  written,
} from "../../app/forms/submission";
import {
  changedIn,
  inFields,
  readValues,
  readVersions,
  shownAnew,
  toBody,
  type Values,
  withWas,
} from "../../app/forms/values";

const A = "0193a6d0-0000-7000-8000-000000000011";
const B = "0193a6d0-0000-7000-8000-000000000012";

/** The form of step 3.4, on paper: an exchange whose two fees come from two accounts. */
const EXCHANGE = {
  "debit.account_id": A,
  "debit.currency": "USD",
  "debit.amount": "1,300.50",
  "debit.booked_on": "2026-10-01",
  "credit.account_id": B,
  "credit.currency": "GEL",
  "credit.amount": "3511.35",
  "credit.booked_on": "2026-10-02",
};
const FEES = {
  "fees.0.account_id": A,
  "fees.0.currency": "USD",
  "fees.0.quantity": "5.00",
  "fees.0.booked_on": "2026-10-01",
  "fees.1.account_id": B,
  "fees.1.currency": "GEL",
  "fees.1.quantity": "2.50",
  "fees.1.booked_on": "2026-10-02",
};
const AMOUNTS = ["debit.amount", "credit.amount", "fees.*.quantity"] as const;

/** The compiler compares the names of the amounts, and what is expected, with the contract. */
const exchange = (values: Values) =>
  toBody<Omit<FxRequest, "type">>(values, AMOUNTS);
/** For names that no contract has. */
const body = (values: Values, amounts: readonly string[] = []) =>
  toBody<Record<string, Decimal>>(values, amounts);

describe("names become a request", () => {
  test("flat ones", () => {
    expect(body({ price: "0.72", quoted_on: "2026-10-31" }, ["price"])).toEqual(
      { price: "0.72", quoted_on: "2026-10-31" },
    );
  });

  test("an exchange with two fees", () => {
    expect(exchange({ ...EXCHANGE, ...FEES })).toEqual({
      debit: {
        account_id: A,
        currency: "USD",
        amount: "1300.50",
        booked_on: "2026-10-01",
      },
      credit: {
        account_id: B,
        currency: "GEL",
        amount: "3511.35",
        booked_on: "2026-10-02",
      },
      fees: [
        {
          account_id: A,
          currency: "USD",
          quantity: "5.00",
          booked_on: "2026-10-01",
        },
        {
          account_id: B,
          currency: "GEL",
          quantity: "2.50",
          booked_on: "2026-10-02",
        },
      ],
    });
  });

  test("once the first fee was taken out, the other one alone is sent", () => {
    const left = {
      ...EXCHANGE,
      "fees.0.account_id": B,
      "fees.0.currency": "GEL",
      "fees.0.quantity": "2.50",
      "fees.0.booked_on": "2026-10-02",
    };
    expect(exchange(left).fees).toEqual([
      {
        account_id: B,
        currency: "GEL",
        quantity: "2.50",
        booked_on: "2026-10-02",
      },
    ]);
  });

  test("a list has its rows by their places, and not in the order of the names", () => {
    expect(body({ "fees.1.a": "second", "fees.0.a": "first" }, [])).toEqual({
      fees: [{ a: "first" }, { a: "second" }],
    });
  });

  test("an empty value is left out, and an empty row keeps its place", () => {
    expect(
      body(
        { note: "", "fees.0.quantity": "", "fees.1.quantity": "2.50" },
        AMOUNTS,
      ),
    ).toEqual({ fees: [{}, { quantity: "2.50" }] });
  });

  test("a name with _ is left out at any depth", () => {
    expect(
      body(
        { _turned: "yes", "fees.0._open": "yes", "fees.0.a": "1", b: "2" },
        [],
      ),
    ).toEqual({ fees: [{ a: "1" }], b: "2" });
  });

  test("no name changes a prototype", () => {
    // As it comes from storage, where they are names like any other.
    const values = readValues(
      JSON.parse('{"__proto__.price":"1","constructor.prototype.price":"2"}'),
    );
    expect(JSON.stringify(body(values ?? {}))).toBe(
      '{"constructor":{"prototype":{"price":"2"}}}',
    );
    expect(({} as Record<string, unknown>).price).toBeUndefined();
  });

  test.each([
    ["a gap", { "fees.0.a": "1", "fees.2.a": "3" }],
    ["no first row", { "fees.1.a": "1" }],
    ["a place that is written in another way", { "fees.00.a": "1" }],
    ["a place beside a name", { "fees.0.a": "1", "fees.b": "2" }],
    ["a value where a list is", { "fees.0.a": "1", fees: "2" }],
  ])("%s in a list is a mistake of ours", (_, values) => {
    expect(() => body(values, [])).toThrow();
  });

  test.each([
    ["1,300.50", "1300.50"],
    [" 1 300.500000000000000001 ", "1300.500000000000000001"],
    ["0.720", "0.720"],
    // Nobody can read these, so the ledger is to refuse them.
    ["1,300", "1,300"],
    ["ten", "ten"],
    ["-5", "-5"],
  ])("an amount typed as %j is sent as %j", (typed, sent) => {
    expect(body({ price: typed }, ["price"])).toEqual({ price: sent });
    // Elsewhere it is no amount.
    expect(body({ source: typed }, ["price"])).toEqual({ source: typed });
  });
});

const VERSION = { id: "v1", values: { price: "0.72", _turned: "yes" } };

describe("what comes from storage or from a request", () => {
  test("is taken if a form has written it", () => {
    expect(readValues(VERSION.values)).toEqual(VERSION.values);
    expect(readValues({})).toEqual({});
    expect(readVersions([VERSION])).toEqual([VERSION]);
    expect(readVersions([])).toEqual([]);
  });

  test.each([
    [null],
    [undefined],
    ["text"],
    [5],
    [["0.72"]],
    [{ price: 0.72 }],
    [{ price: null }],
    [{ price: { amount: "0.72" } }],
  ])("%j is no record of values", (found) => {
    expect(readValues(found)).toBeNull();
  });

  test.each([
    [null],
    [{}],
    ["[]"],
    [[null]],
    [[{ values: {} }]],
    [[{ id: "v1" }]],
    [[{ id: 1, values: {} }]],
    [[{ id: "", values: {} }]],
    [[{ id: "v1", values: { price: 1 } }]],
    [[VERSION, { id: "v2" }]],
  ])("%j is no list of versions", (found) => {
    expect(readVersions(found)).toBeNull();
  });
});

describe("a refusal", () => {
  const refusal = (fields: FieldError[], retryAfter: string | null = null) =>
    new ApiRefused(
      422,
      { reason: "validation_error", message: "For the log", fields },
      retryAfter,
    );

  test("stands at its field, with every reason", () => {
    const answer = refused(
      "v1",
      refusal([
        { path: "price", reason: "not_positive" },
        { path: "price", reason: "scale_exceeded" },
        { path: "fees.1.quantity", reason: "invalid_decimal" },
      ]),
      ["price", "fees.0.quantity", "fees.1.quantity"],
    );
    expect(answer.data).toEqual({
      id: "v1",
      state: "refused",
      reason: "validation_error",
      retryAfter: null,
      fields: {
        price: ["not_positive", "scale_exceeded"],
        "fees.1.quantity": ["invalid_decimal"],
      },
      others: [],
    });
    expect(answer.init).toEqual({ status: 422 });
  });

  test("of a path that isn't on the form goes to the top, and nothing is dropped", () => {
    const { data } = refused(
      "v1",
      refusal([
        { path: "fees", reason: "too_long" },
        { path: "constructor", reason: "missing" },
        { path: "price", reason: "not_positive" },
        { path: "", reason: "ambiguous_asset" },
      ]),
      ["price", "fees.0.quantity"],
    );
    expect(data).toMatchObject({
      fields: { price: ["not_positive"] },
      others: [
        { path: "fees", reason: "too_long" },
        { path: "constructor", reason: "missing" },
        { path: "", reason: "ambiguous_asset" },
      ],
    });
  });

  test("may name no field and no reason, and keeps its status and the time to wait", () => {
    const answer = refused("v1", new ApiRefused(503, null, "30"), ["price"]);
    expect(answer.data).toEqual({
      id: "v1",
      state: "refused",
      reason: null,
      retryAfter: "30",
      fields: {},
      others: [],
    });
    expect(answer.init).toEqual({ status: 503 });
    // The header may be a date too.
    const date = refused(
      "v1",
      refusal([], "Fri, 25 Dec 2026 10:00:00 GMT"),
      [],
    );
    expect(date.data).toMatchObject({ retryAfter: null });
  });
});

test("the other answers have a status that keeps the loaders from running", () => {
  expect(otherPerson("v1")).toMatchObject({
    data: { id: "v1", state: "other_person" },
    init: { status: 409 },
  });
  expect(unreachable("v1", "sign_in")).toMatchObject({
    data: { id: "v1", state: "unreachable", why: "sign_in" },
    init: { status: 503 },
  });
  expect(unknown("v1", ["0.72"], 502)).toMatchObject({
    data: { id: "v1", state: "unknown", current: ["0.72"] },
    init: { status: 502 },
  });
});

describe("a submission", () => {
  const SAVE: Submission = {
    id: "v2",
    version: "v2",
    key: null,
    person: A,
    values: { price: "1,300.50", source: "Bank A, 31 Oct\n– №1", _turned: "" },
    marked: [VERSION, { id: "v2", values: { price: "1,300.50" } }],
  };
  const LOOK: Submission = {
    ...SAVE,
    id: "look",
    version: null,
    values: null,
  };
  /** A marked version that is sent again, under the key of its form. */
  const AGAIN: Submission = { ...SAVE, id: "s3", key: newKey() };

  test.each([
    ["a save", SAVE],
    ["a look-up", LOOK],
    ["a version that is sent again, with its key,", AGAIN],
  ])("%s arrives as it was sent", (_, submission) => {
    expect(readSubmission(written(submission))).toEqual(submission);
  });

  test("a marked version makes the same body again", () => {
    const { marked } = readSubmission(written(LOOK));
    expect(marked.map(({ values }) => body(values, ["price"]))).toEqual([
      { price: "0.72" },
      { price: "1300.50" },
    ]);
  });

  test("a value can't pass for what the form says about itself", () => {
    const sent = {
      ...SAVE,
      values: {
        price: "1",
        _person: B,
        _look: "yes",
        _key: newKey(),
        _version: "v1",
      },
    };
    expect(readSubmission(written(sent))).toEqual({
      ...SAVE,
      values: { price: "1" },
    });
  });

  const changed = (
    change: (form: FormData) => void,
    submission: Submission = SAVE,
  ) => {
    const form = written(submission);
    change(form);
    return form;
  };
  test.each<[string, FormData]>([
    ["nothing", new FormData()],
    [
      "no ID",
      changed((it) => {
        it.delete("_id");
      }),
    ],
    [
      "an empty ID",
      changed((it) => {
        it.set("_id", "");
      }),
    ],
    [
      "no person",
      changed((it) => {
        it.delete("_person");
      }),
    ],
    [
      "two people",
      changed((it) => {
        it.append("_person", B);
      }),
    ],
    [
      "no marks",
      changed((it) => {
        it.delete("_marked");
      }),
    ],
    [
      "marks that nobody can read",
      changed((it) => {
        it.set("_marked", "[{");
      }),
    ],
    [
      "marks of another form",
      changed((it) => {
        it.set("_marked", "{}");
      }),
    ],
    [
      "a save without its mark",
      changed((it) => {
        it.set("_marked", "[]");
      }),
    ],
    [
      "a save of a version without its mark",
      changed((it) => {
        it.set("_version", "v9");
      }),
    ],
    [
      "a save without a version",
      changed((it) => {
        it.delete("_version");
      }),
    ],
    [
      "a look-up of one version",
      changed((it) => {
        it.set("_version", "v1");
      }, LOOK),
    ],
    [
      "a file",
      changed((it) => {
        it.set("price", new File(["1"], "a.txt"));
      }),
    ],
    [
      "a value twice",
      changed((it) => {
        it.append("price", "2");
      }),
    ],
    [
      "a look-up with values",
      changed((it) => {
        it.set("price", "1");
      }, LOOK),
    ],
    [
      "a look-up of nothing",
      changed((it) => {
        it.set("_marked", "[]");
      }, LOOK),
    ],
  ])("%s is what no form sends", (_, form) => {
    expect(() => readSubmission(form)).toThrow(
      expect.objectContaining({ data: null, init: { status: 400 } }),
    );
  });
});

test.each([
  ["/rates/new", "", "/rates/new"],
  [
    "/rates/new",
    "?currency=CAD&quote_currency=USD&return_to=%2Frates&on=2026-10-31&in=GEL",
    "/rates/new?currency=CAD&quote_currency=USD",
  ],
  ["/rates/new", "?on=2026-10-31", "/rates/new"],
  // Everything else says which form it is.
  ["/rates/new", "?asset_id=1&once=on", "/rates/new?asset_id=1&once=on"],
  ["/accounts/new", "?currency=CAD", "/accounts/new?currency=CAD"],
])("the form at %s%s is %s", (pathname, search, address) => {
  expect(formAddress({ pathname, search })).toBe(address);
});

describe("what a change sends", () => {
  const NAMES = ["name", "country"];
  const shown = { "_was.name": "Bank A", "_was.country": "GE" };
  const values = (name: string, country: string): Values => ({
    name,
    country,
    ...shown,
  });

  test("is what differs from what the form showed", () => {
    expect(changedIn(values("Bank A Group", "GE"), [], NAMES)).toEqual({
      name: "Bank A Group",
    });
    expect(changedIn(values("Bank A", "GE"), [], NAMES)).toEqual({});
  });

  test("is also what an earlier version that may have been saved says otherwise", () => {
    const marked = [{ id: "v1", values: values("Bank A Group", "GE") }];
    expect(changedIn(values("Bank A", "CA"), marked, NAMES)).toEqual({
      name: "Bank A",
      country: "CA",
    });
  });

  test("is never an empty value", () => {
    expect(changedIn(values("", "GE"), [], NAMES)).toEqual({});
    const marked = [{ id: "v1", values: values("Bank F", "GE") }];
    expect(changedIn(values("", "GE"), marked, NAMES)).toEqual({});
  });
});

describe("what a restored form that changes something shows", () => {
  const typed: Values = {
    name: "Bank A Group",
    type: "bank",
    "_was.name": "Bank A",
    "_was.type": "bank",
  };
  const now = withWas({ name: "Bank A (old)", type: "broker" });

  test("is the present value where nothing was typed, and what was typed elsewhere", () => {
    expect(shownAnew(typed, now)).toEqual({
      name: "Bank A Group",
      type: "broker",
      "_was.name": "Bank A (old)",
      "_was.type": "broker",
    });
  });

  test("is what was typed for a form that only records something", () => {
    const values = { price: "0.72", source: "Bank A" };
    // The same object, so that nothing seems to have changed.
    expect(shownAnew(values, { price: "", quoted_on: "2026-10-31" })).toBe(
      values,
    );
  });
});

describe("a change with a marked version", () => {
  const NAMES = ["currency", "consent"];
  const loaded = withWas({ currency: "USD", consent: "false" });
  /** The consent was changed and sent, and no answer came. */
  const first = { ...loaded, consent: "true" };
  const marked = [{ id: "v1", values: first }];
  /** What the look-up finds: the currency was changed somewhere else. */
  const found = { currency: "RUB", consent: "false" };

  test("shows what was typed until a look-up has answered", () => {
    expect(inFields(first, marked, loaded)).toBe(first);
  });

  test("shows what the look-up found where neither the person nor a marked version changed anything", () => {
    expect(inFields(first, marked, loaded, found)).toEqual({
      currency: "RUB",
      consent: "true",
      "_was.currency": "RUB",
      "_was.consent": "false",
    });
  });

  test("keeps in its field what was typed or sent", () => {
    const typed = { ...first, currency: "GEL" };
    expect(inFields(typed, marked, loaded, found)).toMatchObject({
      currency: "GEL",
      consent: "true",
    });
    // Also once the ledger has something else there.
    const later = { currency: "RUB", consent: "true" };
    expect(inFields(first, marked, loaded, later)).toMatchObject({
      consent: "true",
      "_was.consent": "false",
    });
  });

  test("never sends a field that nobody changed", () => {
    const shown = inFields(first, marked, loaded, found);
    expect(changedIn(shown, marked, NAMES)).toEqual({ consent: "true" });
  });

  test("sends the old value of such a field once it is chosen again", () => {
    const shown = inFields(first, marked, loaded, found);
    expect(changedIn({ ...shown, currency: "USD" }, marked, NAMES)).toEqual({
      currency: "USD",
      consent: "true",
    });
  });

  test("sends going back to the old value of what a version has sent", () => {
    const shown = inFields(first, marked, loaded, found);
    expect(changedIn({ ...shown, consent: "false" }, marked, NAMES)).toEqual({
      consent: "false",
    });
  });

  test("says of each version what it has sent, also after a later one", () => {
    const shown = inFields(first, marked, loaded, found);
    const second = { id: "v2", values: { ...shown, currency: "USD" } };
    const all = [...marked, second];
    expect(changedIn(first, [], NAMES)).toEqual({ consent: "true" });
    expect(changedIn(second.values, marked, NAMES)).toEqual({
      currency: "USD",
      consent: "true",
    });
    // The currency that the second one sent stays, whatever a later look-up finds.
    expect(inFields(second.values, all, loaded, found)).toMatchObject({
      currency: "USD",
    });
  });

  test("shows what the page was loaded with where there is no mark", () => {
    const now = withWas({ currency: "RUB", consent: "false" });
    expect(inFields(first, [], now)).toMatchObject({ currency: "RUB" });
    expect(inFields(null, [], now)).toBe(now);
  });

  test("leaves a form that only records something as it is", () => {
    const values = { price: "0.72" };
    const sent = [{ id: "v1", values }];
    expect(inFields(values, sent, { price: "" }, { price: "1" })).toBe(values);
    expect(inFields(values, sent, { price: "" })).toBe(values);
  });
});

describe("what keeps a form from being sent", () => {
  test("is a needed field that is empty, also at any place of a list", () => {
    const values = {
      label: "Current",
      "currencies.0": "GEL",
      "currencies.1": "",
      note: "",
    };
    expect(problemsIn(values, ["label", "currencies.*"], [])).toEqual({
      "currencies.1": reasonText("missing"),
    });
    // A list without rows lacks nothing.
    expect(problemsIn({ label: "x" }, ["label", "currencies.*"], [])).toEqual(
      {},
    );
  });

  test("an exact list path is required only at its named index, alongside wildcard paths", () => {
    expect(
      problemsIn(
        { "fees.0.account_id": "", "fees.1.currency": "" },
        ["fees.1.account_id", "fees.*.currency"],
        [],
      ),
    ).toEqual({
      "fees.1.account_id": reasonText("missing"),
      "fees.1.currency": reasonText("missing"),
    });
  });
});

test.each([
  [newKey(), true],
  ["0193A6D0-0000-7000-8000-000000000011", true],
  ["0193a6d0-0000-7000-8000-00000000001", false],
  [`${newKey()} `, false],
  ["", false],
  [null, false],
  [1, false],
])("%j is a key: %s", (found, expected) => {
  expect(isKey(found)).toBe(expected);
});

describe("the draft of a form with a key", () => {
  const AT = "portled-ui:draft:somebody:/operations/new/cash_in";
  const storage = () => {
    const held = new Map<string, string>();
    return {
      getItem: (key: string) => held.get(key) ?? null,
      setItem: (key: string, value: string) => void held.set(key, value),
      removeItem: (key: string) => void held.delete(key),
    };
  };
  const browser = () => {
    vi.stubGlobal("sessionStorage", storage());
    vi.stubGlobal("localStorage", storage());
  };
  const stored = () =>
    JSON.parse(sessionStorage.getItem(AT) ?? "null") as unknown;

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("has one from the start, writes it with each write, and restores it", () => {
    browser();
    const opened = new Opening(AT, true);
    const { key } = opened.state();
    expect(isKey(key)).toBe(true);
    // Nothing is written before something is typed.
    expect(stored()).toBeNull();
    opened.change({ price: "1" });
    expect(stored()).toMatchObject({ key, values: { price: "1" } });

    const again = new Opening(AT, true);
    expect(again.state()).toMatchObject({ key, restored: true });
    // Another form, and the next one after a save, has another one.
    again.clear();
    expect(new Opening(AT, true).state().key).not.toBe(key);
  });

  test.each([
    ["no key", {}],
    ["a key that isn't one", { key: "1" }],
  ])("is none that a form has written with %s", (_, more) => {
    browser();
    const other = new Opening(AT, false);
    other.change({ price: "1" });
    sessionStorage.setItem(
      AT,
      JSON.stringify({ ...(stored() as object), ...more }),
    );

    const opened = new Opening(AT, true);
    expect(opened.state()).toMatchObject({ values: null, restored: false });
    expect(stored()).toBeNull();
  });

  test("a form without one writes none", () => {
    browser();
    const opened = new Opening(AT, false);
    opened.change({ price: "1" });
    expect(opened.state().key).toBeNull();
    expect(stored()).not.toHaveProperty("key");
  });
});
