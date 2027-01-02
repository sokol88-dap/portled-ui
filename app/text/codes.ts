// The sentence for each code of the API, and the words for the values of its enumerations. A newer API may send one that
// isn't here, so each function has a general sentence. tests/unit/reason-codes.test.ts compares the tables with the
// contract.

import { text } from "./text";

/** From a code to the key of its sentence, by the name of the contract's list. */
export const CODES = {
  ErrorReason: {
    invalid_host: "reason.not_understood",
    bad_request: "reason.not_understood",
    method_not_allowed: "reason.not_understood",
    not_authenticated: "reason.sign_in",
    invalid_token: "reason.sign_in",
    access_denied: "reason.access_denied",
    account_disabled: "reason.account_disabled",
    not_found: "error.not_found",
    idempotency_key_reused: "reason.idempotency_key_reused",
    stale_revision: "reason.stale_revision",
    insufficient_quantity: "reason.insufficient_quantity",
    lot_not_available: "reason.lot_not_available",
    lot_allocation_conflict: "reason.lot_allocation_conflict",
    opening_exists: "reason.opening_exists",
    asset_identifier_exists: "reason.asset_identifier_exists",
    import_not_in_review: "reason.import_not_in_review",
    unresolved_items: "reason.unresolved_items",
    import_already_committed: "reason.import_already_committed",
    candidate_already_linked: "reason.candidate_already_linked",
    original_unavailable: "reason.original_unavailable",
    file_too_large: "reason.file_too_large",
    validation_error: "reason.validation_error",
    internal_server_error: "reason.internal_server_error",
    object_store_unavailable: "reason.object_store_unavailable",
    identity_provider_unavailable: "reason.identity_provider_unavailable",
  },
  FieldReason: {
    missing: "reason.missing",
    string_too_short: "reason.empty",
    string_too_long: "reason.too_long",
    string_pattern_mismatch: "reason.pattern",
    greater_than_equal: "reason.too_small",
    less_than_equal: "reason.too_large",
    too_long: "reason.too_large",
    invalid_decimal: "reason.invalid_decimal",
    scale_exceeded: "reason.scale_exceeded",
    invalid_date: "reason.invalid_date",
    unknown_currency: "reason.unknown_currency",
    unknown_country: "reason.unknown_country",
    invalid_isin: "reason.invalid_isin",
    closed_before_opened: "reason.closed_before_opened",
    institution_change_forbidden: "reason.institution_change_forbidden",
    not_a_term_deposit: "reason.not_a_term_deposit",
    received_before_sent: "reason.received_before_sent",
    settled_before_traded: "reason.settled_before_traded",
    not_positive: "reason.not_positive",
    below_zero: "reason.below_zero",
    duplicate_lot: "reason.duplicate_lot",
    lots_exceed_quantity: "reason.lots_exceed_quantity",
    not_before_opening: "reason.not_before_opening",
    ambiguous_asset: "reason.ambiguous_asset",
    account_not_opened: "reason.account_not_opened",
    account_closed: "reason.account_closed",
    legs_before_opening: "reason.legs_before_opening",
    legs_after_closing: "reason.legs_after_closing",
    snapshots_before_opening: "reason.snapshots_before_opening",
    snapshots_after_closing: "reason.snapshots_after_closing",
    same_account: "reason.same_account",
    fiat_asset: "reason.fiat_asset",
    same_currency: "reason.same_currency",
    already_superseded: "reason.already_superseded",
    breakdown_mismatch: "reason.breakdown_mismatch",
    in_transit_at_account: "reason.in_transit_at_account",
    empty_file: "reason.empty_file",
    not_applicable: "reason.not_applicable",
    not_classified: "reason.not_classified",
    not_joinable: "reason.not_joinable",
    not_active: "reason.not_active",
    unknown_account_ref: "reason.unknown_account_ref",
    unknown_asset: "reason.unknown_asset",
    duplicate_terms: "reason.duplicate_terms",
    // Only a mistake in Portled can cause these.
    extra_forbidden: "reason.not_taken",
    owner_override_forbidden: "reason.not_taken",
    invalid_cursor: "reason.not_taken",
    invalid_variant: "reason.not_taken",
    json_invalid: "reason.not_taken",
    model_attributes_type: "reason.not_taken",
    string_type: "reason.not_taken",
    string_unicode: "reason.not_taken",
    int_type: "reason.not_taken",
    int_parsing: "reason.not_taken",
    int_parsing_size: "reason.not_taken",
    int_from_float: "reason.not_taken",
    finite_number: "reason.not_taken",
    bool_type: "reason.not_taken",
    bool_parsing: "reason.not_taken",
    uuid_type: "reason.not_taken",
    uuid_parsing: "reason.not_taken",
    enum: "reason.not_taken",
    literal_error: "reason.not_taken",
    list_type: "reason.not_taken",
    union_tag_invalid: "reason.not_taken",
    union_tag_not_found: "reason.not_taken",
  },
  ImportFailureReason: {
    unsupported_format: "failure.unsupported_format",
    xls_is_html: "failure.xls_is_html",
    password_protected: "failure.password_protected",
    corrupt_file: "failure.corrupt_file",
    empty_document: "failure.empty_document",
    no_text_after_ocr: "failure.no_text_after_ocr",
    document_too_large: "failure.document_too_large",
    model_refused: "failure.model_refused",
    cloud_processing_disabled: "failure.cloud_processing_disabled",
    original_unavailable: "failure.original_unavailable",
    extraction_retries_exhausted: "failure.extraction_retries_exhausted",
  },
  IssueCode: {
    invalid_value: "issue.invalid_value",
    currency_ambiguous: "issue.currency_ambiguous",
    sign_mismatch: "issue.sign_mismatch",
    reconciliation_discrepancy: "issue.reconciliation_discrepancy",
    reconciliation_insufficient_data: "issue.reconciliation_insufficient_data",
    evidence_missing: "issue.evidence_missing",
    account_unmapped: "issue.account_unmapped",
    ocr_correction_unconfirmed: "issue.ocr_correction_unconfirmed",
    model_retry_exhausted: "issue.model_retry_exhausted",
    ambiguous_layout: "issue.ambiguous_layout",
  },
  InvalidValueReason: {
    scale_exceeded: "issue.value.scale_exceeded",
    invalid_date: "issue.value.invalid_date",
  },
  UncountedReason: {
    account: "issue.uncounted.account",
    amount: "issue.uncounted.amount",
    currency: "issue.uncounted.currency",
    sign: "issue.uncounted.sign",
    components: "issue.uncounted.components",
    unclassified: "issue.uncounted.unclassified",
    section: "issue.uncounted.section",
  },
  /** One list for two fields of an issue: what the statement lacks, and what it states twice. */
  StatedBalances: {
    unstated: {
      opening: "issue.unstated.opening",
      closing: "issue.unstated.closing",
      opening_and_closing: "issue.unstated.opening_and_closing",
    },
    conflicting: {
      opening: "issue.conflicting.opening",
      closing: "issue.conflicting.closing",
      opening_and_closing: "issue.conflicting.opening_and_closing",
    },
  },
} as const;

/** From a value to the key of its words, by the name of the contract's enumeration. */
export const WORDS = {
  AssetClass: {
    security: "asset_catalog.security",
    crypto: "asset_catalog.crypto",
    fiat: "asset_catalog.fiat",
  },
  OperationType: {
    cash_in: "operation.cash_in",
    cash_out: "operation.cash_out",
    transfer: "operation.transfer",
    fx: "operation.fx",
    buy: "operation.buy",
    sell: "operation.sell",
    interest: "operation.interest",
    dividend: "operation.dividend",
    fee: "operation.fee",
    tax_withheld: "operation.tax_withheld",
    restrict: "operation.restrict",
    release: "operation.release",
  },
  AccountKind: {
    bank: "account.bank",
    term_deposit: "account.term_deposit",
    wallet: "account.wallet",
    exchange: "account.exchange",
    brokerage: "account.brokerage",
    pension: "account.pension",
  },
  InstitutionType: {
    bank: "institution.type_bank",
    broker: "institution.type_broker",
    exchange: "institution.type_exchange",
    pension_provider: "institution.type_pension_provider",
    other: "institution.type_other",
  },
  Compounding: {
    none: "terms.compounding_none",
    daily: "terms.compounding_daily",
    monthly: "terms.compounding_monthly",
    quarterly: "terms.compounding_quarterly",
    annually: "terms.compounding_annually",
  },
  Renewal: {
    none: "terms.renewal_none",
    automatic: "terms.renewal_automatic",
  },
  EarlyWithdrawal: {
    allowed: "terms.withdrawal_allowed",
    with_penalty: "terms.withdrawal_with_penalty",
    not_allowed: "terms.withdrawal_not_allowed",
  },
  PaymentKind: {
    interest: "terms.payment_interest",
    principal: "terms.payment_principal",
  },
  Role: {
    cash_in: "operation.cash_in",
    cash_out: "operation.cash_out",
    transfer_out: "role.transfer_out",
    transit_in: "role.transit_in",
    transit_out: "role.transit_out",
    transfer_in: "role.transfer_in",
    fx_debit: "role.fx_debit",
    fx_credit: "role.fx_credit",
    purchase: "role.purchase",
    payment: "role.payment",
    sale: "role.sale",
    proceeds: "role.proceeds",
    interest: "operation.interest",
    dividend: "operation.dividend",
    fee: "operation.fee",
    tax_withheld: "operation.tax_withheld",
    restrict: "operation.restrict",
    release: "operation.release",
  },
  ComponentKind: {
    gross: "component.gross",
    withholding: "component.withholding",
    fee: "component.fee",
  },
  LotBasis: {
    explicit: "lot.explicit",
    single_candidate: "lot.single_candidate",
    import: "lot.import",
  },
  RevisionKind: {
    original: "revision.original",
    replace: "revision.replace",
    void: "revision.void",
  },
} as const;

/** For a value that the table doesn't have. */
const GENERAL = {
  AssetClass: "asset_catalog.unknown_class",
  OperationType: "operation.unknown",
  AccountKind: "account.kind_unknown",
  InstitutionType: "institution.type_unknown",
  Compounding: "terms.unknown",
  Renewal: "terms.unknown",
  EarlyWithdrawal: "terms.unknown",
  PaymentKind: "terms.unknown",
  Role: "role.unknown",
  ComponentKind: "component.unknown",
  LotBasis: "lot.unknown",
  RevisionKind: "revision.unknown",
} as const satisfies Record<keyof typeof WORDS, string>;

/** What a value of an enumeration is in words: `wordFor("OperationType", "fx")`. */
export function wordFor(list: keyof typeof WORDS, value: string): string {
  const table: Readonly<Record<string, WordKey>> = WORDS[list];
  return text(keyOf(table, value) ?? GENERAL[list]);
}

type Tables = typeof WORDS;
type WordKey = {
  [List in keyof Tables]: Tables[List][keyof Tables[List]];
}[keyof Tables];

/**
 * Why the API refused a request or a field of it. `validation_error` never stands alone: whoever shows it shows its
 * fields too, because they say more.
 */
export function reasonText(reason: string): string {
  return text(
    keyOf(CODES.ErrorReason, reason) ??
      keyOf(CODES.FieldReason, reason) ??
      "reason.unknown",
  );
}

/** Why the file of an import couldn't be read. */
export function failureText(reason: string): string {
  return text(keyOf(CODES.ImportFailureReason, reason) ?? "failure.unknown");
}

/** What is wrong or uncertain about an item of an import, with what its detail says about it. */
export function issueText({
  code,
  detail,
}: {
  code: string;
  detail?: Readonly<Record<string, string>> | null;
}): string {
  const sentence = text(keyOf(CODES.IssueCode, code) ?? "issue.unknown");
  const { reason, uncounted, unstated, conflicting } = detail ?? {};
  const more = [
    keyOf(CODES.InvalidValueReason, reason),
    keyOf(CODES.UncountedReason, uncounted),
    keyOf(CODES.StatedBalances.unstated, unstated),
    keyOf(CODES.StatedBalances.conflicting, conflicting),
  ].filter((key) => key !== undefined);
  return [sentence, ...more.map((key) => text(key))].join(" ");
}

/** Only an entry of the table itself counts: every object has a `constructor`. */
function keyOf<Key extends string>(
  table: Readonly<Record<string, Key>>,
  code = "",
): Key | undefined {
  return Object.hasOwn(table, code) ? table[code] : undefined;
}
