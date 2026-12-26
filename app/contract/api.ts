// Written by scripts/generate-api-types.ts from docs/contracts/portled-api-v1.json, version 1.6.0. Never edit it:
// npm run contract:generate writes it anew, and npm run contract:check fails when it differs.

import type { Decimal } from "../amounts/amount";
import type { BusinessDate } from "../dates/business-date";
import type { Timestamp } from "../dates/timestamp";

export interface Account {
  allow_negative: boolean;
  closed_on: BusinessDate | null;
  currencies: string[];
  custody_country: string | null;
  id: string;
  institution_id: string | null;
  kind: AccountKind;
  label: string;
  opened_on: BusinessDate | null;
  status: AccountStatus;
  terms: DepositTerms | null;
  tracking_mode: TrackingMode;
}

export interface AccountChanges {
  closed_on?: BusinessDate;
  institution_id?: string;
  label?: string;
  opened_on?: BusinessDate;
  terms?: DepositTermsRequest;
}

export interface AccountHolder {
  account_id: string;
  kind: "account";
}

export type AccountKind = "bank" | "term_deposit" | "wallet" | "exchange" | "brokerage" | "pension" | (string & {});

export type AccountKindInput = "bank" | "term_deposit" | "wallet" | "exchange" | "brokerage" | "pension";

export interface AccountMapping {
  account_id: string | null;
  label: string | null;
  ref: string;
}

export type AccountStatus = "open" | "closed" | (string & {});

export type AccountStatusInput = "open" | "closed";

export interface Asset {
  class: AssetClass;
  fiat_code: string | null;
  id: string;
  identifiers: (IsinIdentifier | TickerIdentifier | ContractIdentifier)[];
  name: string;
}

export interface AssetChanges {
  identifiers?: (IsinIdentifier | TickerIdentifier | ContractIdentifier)[];
  name?: string;
}

export type AssetClass = "fiat" | "security" | "crypto" | (string & {});

export type AssetClassInput = "fiat" | "security" | "crypto";

export interface Availability {
  available: Decimal;
  blocked: Decimal;
  contractually_restricted: Decimal;
  in_transit: Decimal;
  pension_restricted: Decimal;
}

export interface Balance {
  history_status: HistoryStatus;
  quantity: Decimal | null;
}

export interface BalanceChange {
  account_id: string;
  after: Balance;
  asset_id: string;
  before: Balance;
}

export interface BalanceSnapshot {
  account_id: string;
  active: boolean;
  asset_id: string;
  available: Decimal | null;
  blocked: Decimal | null;
  document_date: BusinessDate | null;
  evidence: RecordEvidence[];
  id: string;
  in_transit: Decimal | null;
  observed_on: BusinessDate;
  purpose: SnapshotPurpose;
  quantity: Decimal;
  reason: string | null;
  reconciliation: Reconciliation | null;
  restricted: Decimal | null;
  source: string;
  supersedes_id: string | null;
}

export type Bucket = "available" | "blocked" | "in_transit" | (string & {});

export interface BuyRequest {
  asset_id: string;
  cash_account_id: string;
  custody_account_id: string;
  fees?: ItemisedFee[];
  settle_on?: BusinessDate | null;
  trade_amount: Decimal;
  trade_currency: string;
  trade_on: BusinessDate;
  type: "buy";
  units: Decimal;
}

export interface Candidate {
  difference?: string | null;
  item_id?: string | null;
  rule: Rule;
  target_id?: string | null;
  target_kind?: TargetKind | null;
}

export interface CashInRequest {
  account_id: string;
  asset_id?: string | null;
  booked_on: BusinessDate;
  currency?: string | null;
  quantity: Decimal;
  type: "cash_in";
}

export interface CashOutRequest {
  account_id: string;
  asset_id?: string | null;
  booked_on: BusinessDate;
  currency?: string | null;
  quantity: Decimal;
  type: "cash_out";
}

export interface CommitRequest {
  expected_revision: number;
}

export interface CommitResult {
  created: number;
  linked: number;
  skipped: number;
}

export interface Committed {
  created: number;
  linked: number;
  operation_ids: string[];
  skipped: number;
  snapshot_ids: string[];
  terms_ids: string[];
}

export type ComponentKind = "gross" | "withholding" | "fee" | (string & {});

export type Compounding = "none" | "daily" | "monthly" | "quarterly" | "annually" | (string & {});

export type CompoundingInput = "none" | "daily" | "monthly" | "quarterly" | "annually";

export interface ContractIdentifier {
  network: string;
  scheme: "contract";
  value: string;
}

export interface Correction {
  balances: BalanceChange[];
  operation: OperationDetail;
}

export interface CorrectionRequest {
  expected_revision: number;
  reason: string;
  replace?: CashInRequest | CashOutRequest | TransferRequest | FxRequest | BuyRequest | SellRequest | InterestRequest | DividendRequest | FeeRequest | TaxWithheldRequest | RestrictRequest | ReleaseRequest | null;
  void?: true | null;
}

export interface Country {
  code: string;
  name: string;
}

export type Coverage = "complete" | "partial" | (string & {});

export interface Currency {
  code: string;
  minor_units: number | null;
  name: string;
}

export interface DepositTerms {
  compounding?: Compounding | null;
  early_withdrawal?: EarlyWithdrawal | null;
  effective_on: BusinessDate;
  expected_payments?: ExpectedPayment[];
  maturity_on?: BusinessDate | null;
  notes?: string | null;
  rate: Decimal;
  rate_unit: RateUnit;
  renewal?: Renewal | null;
  top_ups?: boolean | null;
}

export interface DepositTermsRequest {
  compounding?: CompoundingInput | null;
  early_withdrawal?: EarlyWithdrawalInput | null;
  effective_on: BusinessDate;
  expected_payments?: ExpectedPaymentRequest[];
  maturity_on?: BusinessDate | null;
  notes?: string | null;
  rate: Decimal;
  rate_unit: RateUnitInput;
  renewal?: RenewalInput | null;
  top_ups?: boolean | null;
}

export interface DisclosedAmount {
  account_id?: string | null;
  amount: Decimal;
  asset_id?: string | null;
  currency?: string | null;
}

export interface DividendRequest {
  account_id: string;
  asset_id?: string | null;
  booked_on: BusinessDate;
  components?: IncomeComponents;
  currency?: string | null;
  net_amount: Decimal;
  related_asset_id?: string | null;
  type: "dividend";
}

export interface DraftComponent {
  amount: Decimal;
  component: "gross" | "withholding" | "fee" | (string & {});
  currency: string;
}

export interface DraftExpectedPayment {
  amount: Decimal;
  currency: string;
  due_on: string;
  kind: "interest" | "principal" | (string & {});
}

export interface DraftTerms {
  compounding?: "none" | "daily" | "monthly" | "quarterly" | "annually" | (string & {}) | null;
  early_withdrawal?: "allowed" | "with_penalty" | "not_allowed" | (string & {}) | null;
  effective_on?: string | null;
  expected_payments?: DraftExpectedPayment[];
  maturity_on?: string | null;
  rate?: Decimal | null;
  rate_unit?: "percent_per_year" | (string & {}) | null;
  renewal?: "none" | "automatic" | (string & {}) | null;
  top_ups?: string | null;
}

export type EarlyWithdrawal = "allowed" | "with_penalty" | "not_allowed" | (string & {});

export type EarlyWithdrawalInput = "allowed" | "with_penalty" | "not_allowed";

export interface EditedComponent {
  amount: Decimal;
  component: "gross" | "withholding" | "fee";
  currency: string;
}

export interface EditedPayment {
  amount: Decimal;
  currency: string;
  due_on: BusinessDate;
  kind: "interest" | "principal";
}

export interface EditedTerms {
  compounding?: "none" | "daily" | "monthly" | "quarterly" | "annually" | null;
  early_withdrawal?: "allowed" | "with_penalty" | "not_allowed" | null;
  effective_on?: BusinessDate | null;
  expected_payments?: EditedPayment[];
  maturity_on?: BusinessDate | null;
  rate?: Decimal | null;
  rate_unit?: "percent_per_year" | null;
  renewal?: "none" | "automatic" | null;
  top_ups?: string | null;
}

export interface ErrorDetail {
  asset_id?: string | null;
  current_revision?: number | null;
  fields: FieldError[];
  item_ids?: string[] | null;
  lease_status?: string | null;
  message: string;
  next_chunk_no?: number | null;
  operation_ids?: string[] | null;
  reason: ErrorReason;
  shortfall?: Shortfall | null;
}

export interface ErrorEnvelope {
  error: ErrorDetail;
}

export type ErrorReason = "invalid_host" | "bad_request" | "not_authenticated" | "invalid_token" | "access_denied" | "account_disabled" | "not_found" | "method_not_allowed" | "idempotency_key_reused" | "stale_revision" | "insufficient_quantity" | "lot_not_available" | "lot_allocation_conflict" | "opening_exists" | "asset_identifier_exists" | "import_not_in_review" | "unresolved_items" | "import_already_committed" | "candidate_already_linked" | "original_unavailable" | "file_too_large" | "validation_error" | "internal_server_error" | "object_store_unavailable" | "identity_provider_unavailable" | (string & {});

export interface Evidence {
  bbox: Record<string, string> | null;
  cell_range: string | null;
  excerpt: string;
  fields: string[];
  locator: string;
  page: number | null;
  row_end: number | null;
  row_start: number | null;
  sheet: string | null;
}

export interface ExpectedPayment {
  amount: Decimal;
  currency: string;
  due_on: BusinessDate;
  kind: PaymentKind;
}

export interface ExpectedPaymentRequest {
  amount: Decimal;
  currency: string;
  due_on: BusinessDate;
  kind: PaymentKindInput;
}

export interface FeeRequest {
  account_id: string;
  amount: Decimal;
  asset_id?: string | null;
  booked_on: BusinessDate;
  currency?: string | null;
  related_operation_id?: string | null;
  type: "fee";
}

export interface FieldError {
  path: string;
  reason: FieldReason;
}

export type FieldReason = "missing" | "extra_forbidden" | "invalid_decimal" | "scale_exceeded" | "invalid_date" | "invalid_cursor" | "unknown_currency" | "unknown_country" | "owner_override_forbidden" | "invalid_isin" | "closed_before_opened" | "institution_change_forbidden" | "not_a_term_deposit" | "received_before_sent" | "settled_before_traded" | "not_positive" | "duplicate_lot" | "lots_exceed_quantity" | "not_before_opening" | "invalid_variant" | "ambiguous_asset" | "account_not_opened" | "account_closed" | "legs_before_opening" | "snapshots_before_opening" | "legs_after_closing" | "snapshots_after_closing" | "same_account" | "fiat_asset" | "already_superseded" | "below_zero" | "breakdown_mismatch" | "in_transit_at_account" | "same_currency" | "empty_file" | "not_applicable" | "not_classified" | "not_joinable" | "not_active" | "unknown_account_ref" | "unknown_asset" | "duplicate_terms" | "json_invalid" | "model_attributes_type" | "string_type" | "string_unicode" | "string_too_short" | "string_too_long" | "string_pattern_mismatch" | "int_type" | "int_parsing" | "int_parsing_size" | "int_from_float" | "finite_number" | "greater_than_equal" | "less_than_equal" | "bool_type" | "bool_parsing" | "uuid_type" | "uuid_parsing" | "enum" | "literal_error" | "list_type" | "too_long" | "union_tag_invalid" | "union_tag_not_found" | (string & {});

export interface FxLeg {
  account_id: string;
  amount: Decimal;
  asset_id?: string | null;
  booked_on: BusinessDate;
  currency?: string | null;
}

export interface FxRequest {
  credit: FxLeg;
  debit: FxLeg;
  fees?: ItemisedFee[];
  type: "fx";
}

export type GroupBy = "account_kind" | "institution" | "country" | "currency";

export type HistoryStatus = "anchored" | "unanchored" | "before_first_anchor" | (string & {});

export interface HoldingStatement {
  document_date: BusinessDate | null;
  id: string;
  observed_on: BusinessDate;
  reconciliation: Reconciliation;
  source: string;
}

export interface Import {
  account_id: string | null;
  commit_result: CommitResult | null;
  committed_at: Timestamp | null;
  duplicate_of_id: string | null;
  failure_detail: string | null;
  failure_reason: ImportFailureReason | null;
  file_url: string;
  id: string;
  language: string | null;
  original_filename: string;
  progress: ImportProgress;
  queued_at: Timestamp;
  revision: number;
  size_bytes: number;
  stage: ImportStage;
}

export interface ImportAccepted {
  import_id: string;
  stage: ImportStage;
}

export type ImportFailureReason = "unsupported_format" | "xls_is_html" | "password_protected" | "corrupt_file" | "empty_document" | "no_text_after_ocr" | "document_too_large" | "model_refused" | "cloud_processing_disabled" | "original_unavailable" | "extraction_retries_exhausted" | (string & {});

export interface ImportProgress {
  chunks_saved: number;
}

export type ImportStage = "queued" | "reading" | "extracting" | "checking" | "review" | "committed" | "failed" | (string & {});

export type ImportStageInput = "queued" | "reading" | "extracting" | "checking" | "review" | "committed" | "failed";

export interface IncomeComponents {
  fees?: DisclosedAmount[];
  gross?: DisclosedAmount | null;
  withholding?: DisclosedAmount[];
}

export interface Institution {
  country: string;
  id: string;
  name: string;
  type: InstitutionType;
}

export interface InstitutionChanges {
  country?: string;
  name?: string;
  type?: InstitutionTypeInput;
}

export type InstitutionType = "bank" | "broker" | "exchange" | "pension_provider" | "other" | (string & {});

export type InstitutionTypeInput = "bank" | "broker" | "exchange" | "pension_provider" | "other";

export interface InterestRequest {
  account_id: string;
  asset_id?: string | null;
  booked_on: BusinessDate;
  components?: IncomeComponents;
  currency?: string | null;
  net_amount: Decimal;
  related_asset_id?: string | null;
  type: "interest";
}

export type InvalidValueReason = "scale_exceeded" | "invalid_date" | (string & {});

export interface IsinIdentifier {
  scheme: "isin";
  value: string;
}

export type IssueCode = "invalid_value" | "currency_ambiguous" | "sign_mismatch" | "reconciliation_discrepancy" | "reconciliation_insufficient_data" | "evidence_missing" | "account_unmapped" | "ocr_correction_unconfirmed" | "model_retry_exhausted" | "ambiguous_layout" | (string & {});

export type IssueSource = "api" | "extractor" | (string & {});

export interface Item {
  account: AccountMapping | null;
  candidates: Candidate[];
  changed_since_revision: number | null;
  counter_account: AccountMapping | null;
  decision: ItemDecision | null;
  edits: Record<string, JsonValue>;
  evidence: Evidence[];
  fields: ItemFields;
  id: string;
  issues: ItemIssue[];
  proposal: ProposedDecision | null;
  seq: number;
  status: ItemStatus;
}

export interface ItemChange {
  account_id?: string;
  adopt_as_opening?: boolean;
  decision?: "create" | "link" | "skip";
  edits?: ItemEdits;
  expected_revision?: number;
  reason?: string;
  target_id?: string;
  with_item_id?: string | null;
}

export interface ItemDecision {
  adopt_as_opening: boolean;
  decided_revision: number;
  decision: "create" | "link" | "skip" | (string & {});
  reason: string | null;
  target_id: string | null;
  with_item_id: string | null;
}

export interface ItemEdits {
  account_ref?: string | null;
  amount?: Decimal | null;
  asset_hint?: string | null;
  balance_role?: "opening" | "closing" | null;
  booked_on?: BusinessDate | null;
  components?: EditedComponent[] | null;
  counter_account_id?: string;
  counter_account_ref?: string | null;
  currency?: string | null;
  direction?: "in" | "out" | null;
  document_date?: BusinessDate | null;
  external_id?: string | null;
  kind?: "operation" | "balance_snapshot" | "contract_terms" | "unclassified";
  price?: Decimal | null;
  quantity?: Decimal | null;
  terms?: EditedTerms | null;
  type?: "cash_in" | "cash_out" | "transfer" | "fx" | "buy" | "sell" | "interest" | "dividend" | "fee" | "tax_withheld" | "restrict" | "release" | null;
  value_on?: BusinessDate | null;
}

export interface ItemFields {
  account_ref: string | null;
  amount?: string | null;
  asset_hint?: string | null;
  balance_role?: "opening" | "closing" | (string & {}) | null;
  booked_on?: string | null;
  components?: DraftComponent[];
  counter_account_ref?: string | null;
  currency?: string | null;
  description?: string | null;
  direction?: "in" | "out" | (string & {}) | null;
  document_date?: string | null;
  external_id?: string | null;
  kind: "operation" | "balance_snapshot" | "contract_terms" | "unclassified" | (string & {});
  price?: string | null;
  quantity?: string | null;
  reason?: string | null;
  terms?: DraftTerms | null;
  type: "cash_in" | "cash_out" | "transfer" | "fx" | "buy" | "sell" | "interest" | "dividend" | "fee" | "tax_withheld" | "restrict" | "release" | (string & {}) | null;
  value_on?: string | null;
}

export interface ItemIssue {
  code: IssueCode;
  detail?: { conflicting?: StatedBalances; reason?: InvalidValueReason; uncounted?: UncountedReason; unstated?: StatedBalances; [name: string]: string } | null;
  detail_code?: string | null;
  fields?: string[];
  severity: Severity;
  source: IssueSource;
}

export type ItemStatus = "pending" | "decided" | "withdrawn" | (string & {});

export type ItemStatusInput = "pending" | "decided" | "withdrawn";

export interface ItemisedFee {
  account_id: string;
  asset_id?: string | null;
  booked_on?: BusinessDate | null;
  currency?: string | null;
  lots?: LotPortion[];
  quantity: Decimal;
}

export type JsonValue = unknown;

export interface Leg {
  asset_id: string;
  bucket: Bucket;
  components: LegComponent[];
  effective_on: BusinessDate;
  holder: AccountHolder | TransitHolder;
  leg_no: number;
  lot_status?: LotStatus | null;
  lots?: LegLot[];
  quantity: Decimal;
  role: Role;
}

export interface LegComponent {
  account_id: string | null;
  amount: Decimal;
  asset_id: string;
  kind: ComponentKind;
}

export interface LegLot {
  basis: LotBasis;
  lot_id: string;
  quantity: Decimal;
}

export interface Lot {
  acquired_on: BusinessDate;
  cost_amount: Decimal | null;
  cost_currency: string | null;
  cost_status: "known" | "unknown" | "partial" | (string & {});
  fee_amount: Decimal | null;
  id: string;
  origin_operation_id: string;
  original_quantity: Decimal;
}

export type LotBasis = "explicit" | "single_candidate" | "import" | (string & {});

export interface LotHolding {
  attributable_cost: Decimal | null;
  holder: AccountHolder | TransitHolder;
  lot: Lot | null;
  quantity: Decimal;
  reason: Unattributed | null;
}

export interface LotPortion {
  lot_id: string;
  quantity: Decimal;
}

export type LotStatus = "unresolved" | (string & {});

export interface Me {
  id: string;
  issuer: string;
  subject: string;
}

export interface NewAccount {
  allow_negative?: boolean;
  currencies?: string[];
  custody_country?: string | null;
  institution_id?: string | null;
  kind: AccountKindInput;
  label: string;
  opened_on?: BusinessDate | null;
  tracking_mode: TrackingModeInput;
}

export interface NewAsset {
  class: RegisteredClass;
  identifiers?: (IsinIdentifier | TickerIdentifier | ContractIdentifier)[];
  name: string;
}

export interface NewInstitution {
  country: string;
  name: string;
  type: InstitutionTypeInput;
}

export interface Observation {
  document_date: BusinessDate | null;
  id: string;
  observed_on: BusinessDate;
  source: string;
}

export interface Operation {
  id: string;
  movements: Leg[];
  occurred_on: BusinessDate;
  revision: number;
  status: "active" | "voided" | (string & {});
  type: OperationType;
}

export interface OperationDetail {
  evidence?: RecordEvidence[];
  facts?: CashInRequest | CashOutRequest | TransferRequest | FxRequest | BuyRequest | SellRequest | InterestRequest | DividendRequest | FeeRequest | TaxWithheldRequest | RestrictRequest | ReleaseRequest;
  id: string;
  movements: Leg[];
  occurred_on: BusinessDate;
  revision: number;
  revisions: Revision[];
  status: "active" | "voided" | (string & {});
  type: OperationType;
}

export type OperationType = "cash_in" | "cash_out" | "transfer" | "fx" | "buy" | "sell" | "interest" | "dividend" | "fee" | "tax_withheld" | "restrict" | "release" | (string & {});

export type OperationTypeInput = "cash_in" | "cash_out" | "transfer" | "fx" | "buy" | "sell" | "interest" | "dividend" | "fee" | "tax_withheld" | "restrict" | "release";

export interface Page_Import_ {
  items: Import[];
  next_cursor: string | null;
}

export interface Page_Item_ {
  items: Item[];
  next_cursor: string | null;
}

export interface Page_LotHolding_ {
  items: LotHolding[];
  next_cursor: string | null;
}

export interface Page_Operation_ {
  items: Operation[];
  next_cursor: string | null;
}

export type PaymentKind = "interest" | "principal" | (string & {});

export type PaymentKindInput = "interest" | "principal";

export interface PortfolioSummary {
  as_of: BusinessDate;
  available_known_total: Decimal;
  coverage: Coverage;
  currency: string;
  groups?: SummaryGroup[] | null;
  holdings?: SummaryHolding[] | null;
  known_total: Decimal;
  quotes_used: QuoteUsed[];
  unvalued: Unvalued[];
}

export interface Position {
  asset_id: string;
  availability: Availability | null;
  history_status: HistoryStatus;
  holder: AccountHolder | TransitTransfer;
  observation: Observation | null;
  quantity: Decimal | null;
}

export interface Positions {
  as_of: BusinessDate;
  positions: Position[];
}

export interface ProposedDecision {
  decision: "create" | "link" | (string & {});
  expected_revision?: number | null;
  received_on?: BusinessDate | null;
  target_id?: string | null;
  with_item_id?: string | null;
}

export interface Quote {
  asset_id: string;
  id: string;
  price: Decimal;
  quote_currency: string;
  quoted_on: BusinessDate;
  recorded_at: Timestamp;
  source: string;
}

export interface QuoteRequest {
  asset_id?: string | null;
  currency?: string | null;
  price: Decimal;
  quote_currency: string;
  quoted_on: BusinessDate;
  source: string;
}

export interface QuoteUsed {
  asset_id: string;
  date: BusinessDate;
  price: Decimal;
  quote_currency: string;
  source: string;
}

export type RateUnit = "percent_per_year" | (string & {});

export type RateUnitInput = "percent_per_year";

export interface Reconciliation {
  calculated: Decimal | null;
  difference: Decimal | null;
  history_status: HistoryStatus;
  stated: Decimal;
}

export interface RecordEvidence {
  bbox: Record<string, string> | null;
  cell_range: string | null;
  excerpt: string;
  fields: string[];
  file_url: string;
  import_id: string;
  locator: string;
  page: number | null;
  row_end: number | null;
  row_start: number | null;
  sheet: string | null;
}

export interface ReextractRequest {
  expected_revision: number;
}

export type RegisteredClass = "security" | "crypto";

export interface ReleaseRequest {
  account_id: string;
  asset_id: string;
  evidence: string;
  on: BusinessDate;
  quantity: Decimal;
  type: "release";
}

export type Renewal = "none" | "automatic" | (string & {});

export type RenewalInput = "none" | "automatic";

export interface RestrictRequest {
  account_id: string;
  asset_id: string;
  evidence: string;
  on: BusinessDate;
  quantity: Decimal;
  type: "restrict";
}

export interface ReviewedItem {
  affected: Item[];
  item: Item;
  revision: number;
}

export interface Revision {
  kind: RevisionKind;
  payload: Record<string, JsonValue>;
  reason: string | null;
  recorded_at: Timestamp;
  revision: number;
  type: OperationType;
}

export type RevisionKind = "original" | "replace" | "void" | (string & {});

export type Role = "cash_in" | "cash_out" | "transfer_out" | "transit_in" | "transit_out" | "transfer_in" | "fx_debit" | "fx_credit" | "purchase" | "payment" | "sale" | "proceeds" | "interest" | "dividend" | "fee" | "tax_withheld" | "restrict" | "release" | (string & {});

export type Rule = "reupload" | "external_id" | "pending_transfer" | "same_amount" | "other_leg" | (string & {});

export interface SellRequest {
  asset_id: string;
  cash_account_id: string;
  currency: string;
  custody_account_id: string;
  fees?: ItemisedFee[];
  lots?: LotPortion[];
  proceeds: Decimal;
  settle_on?: BusinessDate | null;
  trade_on: BusinessDate;
  type: "sell";
  units: Decimal;
}

export interface Settings {
  allow_cloud_processing: boolean;
  display_currency: string;
  goal_currency: string;
  spending_country: string | null;
  spending_currency: string | null;
}

export interface SettingsChanges {
  allow_cloud_processing?: boolean;
  display_currency?: string;
  goal_currency?: string;
  spending_country?: string;
  spending_currency?: string;
}

export type Severity = "blocking" | "warning" | (string & {});

export interface Shortfall {
  asset_id: string;
  bucket: Bucket;
  holder: AccountHolder;
  on: BusinessDate;
  quantity: Decimal;
}

export type SnapshotPurpose = "opening" | "statement" | (string & {});

export type SnapshotPurposeInput = "opening" | "statement";

export interface SnapshotRequest {
  account_id: string;
  adopt_as_opening?: boolean;
  asset_id?: string | null;
  available?: Decimal | null;
  blocked?: Decimal | null;
  currency?: string | null;
  document_date?: BusinessDate | null;
  in_transit?: Decimal | null;
  observed_on: BusinessDate;
  purpose: SnapshotPurposeInput;
  quantity: Decimal;
  reason?: string | null;
  restricted?: Decimal | null;
  source: string;
  supersedes_id?: string | null;
}

export type SortOrder = "asc" | "desc";

export type StatedBalances = "opening" | "closing" | "opening_and_closing" | (string & {});

export interface SummaryGroup {
  available_known_total: Decimal;
  coverage: Coverage;
  key: string | null;
  known_total: Decimal;
}

export interface SummaryHolding {
  asset_id: string;
  availability: Availability | null;
  available_value: Decimal | null;
  group_key: string | null;
  history_status: HistoryStatus;
  holder: AccountHolder | TransitTransfer;
  observation: Observation | null;
  quantity: Decimal | null;
  reason: UnvaluedReason | null;
  statement: HoldingStatement | null;
  value: Decimal | null;
}

export type TargetKind = "operation" | "balance_snapshot" | "deposit_terms" | (string & {});

export interface TaxWithheldRequest {
  account_id: string;
  amount: Decimal;
  asset_id?: string | null;
  booked_on: BusinessDate;
  currency?: string | null;
  related_operation_id?: string | null;
  type: "tax_withheld";
}

export interface TickerIdentifier {
  exchange: string;
  scheme: "ticker";
  value: string;
}

export type TrackingMode = "ledger" | "snapshot" | (string & {});

export type TrackingModeInput = "ledger" | "snapshot";

export interface TransferRequest {
  asset_id: string;
  fees?: ItemisedFee[];
  from_account_id: string;
  lots?: LotPortion[];
  quantity: Decimal;
  received_on?: BusinessDate | null;
  sent_on: BusinessDate;
  to_account_id: string;
  type: "transfer";
}

export interface TransitHolder {
  kind: "transit";
  operation_id: string;
}

export interface TransitTransfer {
  from_account_id: string;
  kind: "transit";
  operation_id: string;
  sent_on: BusinessDate;
  to_account_id: string;
}

export type Unattributed = "unresolved_attribution" | "no_lot" | (string & {});

export type UncountedReason = "account" | "amount" | "currency" | "sign" | "components" | "unclassified" | "section" | (string & {});

export interface Unvalued {
  account_id: string | null;
  asset_id: string;
  operation_id: string | null;
  reason: UnvaluedReason;
}

export type UnvaluedReason = "unknown_quantity" | "missing_price" | "missing_fx_rate" | (string & {});

export interface Calls {
  "GET /accounts": {
    query: { institution_id?: string; kind?: AccountKindInput; status?: AccountStatusInput; maturity_from?: BusinessDate; maturity_to?: BusinessDate };
    answers: {
      200: Account[];
      401: ErrorEnvelope;
      403: ErrorEnvelope;
      422: ErrorEnvelope;
      503: ErrorEnvelope;
    };
  };
  "POST /accounts": {
    body: NewAccount;
    answers: {
      201: Account;
      401: ErrorEnvelope;
      403: ErrorEnvelope;
      404: ErrorEnvelope;
      422: ErrorEnvelope;
      503: ErrorEnvelope;
    };
  };
  "GET /accounts/{account_id}": {
    path: { account_id: string };
    query: { as_of?: BusinessDate };
    answers: {
      200: Account;
      401: ErrorEnvelope;
      403: ErrorEnvelope;
      404: ErrorEnvelope;
      422: ErrorEnvelope;
      503: ErrorEnvelope;
    };
  };
  "PATCH /accounts/{account_id}": {
    path: { account_id: string };
    body: AccountChanges;
    answers: {
      200: Account;
      401: ErrorEnvelope;
      403: ErrorEnvelope;
      404: ErrorEnvelope;
      422: ErrorEnvelope;
      503: ErrorEnvelope;
    };
  };
  "GET /assets": {
    query: { class?: AssetClassInput; q?: string; identifier?: string };
    answers: {
      200: Asset[];
      401: ErrorEnvelope;
      403: ErrorEnvelope;
      422: ErrorEnvelope;
      503: ErrorEnvelope;
    };
  };
  "POST /assets": {
    body: NewAsset;
    answers: {
      201: Asset;
      401: ErrorEnvelope;
      403: ErrorEnvelope;
      409: ErrorEnvelope;
      422: ErrorEnvelope;
      503: ErrorEnvelope;
    };
  };
  "GET /assets/{asset_id}": {
    path: { asset_id: string };
    answers: {
      200: Asset;
      401: ErrorEnvelope;
      403: ErrorEnvelope;
      404: ErrorEnvelope;
      422: ErrorEnvelope;
      503: ErrorEnvelope;
    };
  };
  "PATCH /assets/{asset_id}": {
    path: { asset_id: string };
    body: AssetChanges;
    answers: {
      200: Asset;
      401: ErrorEnvelope;
      403: ErrorEnvelope;
      404: ErrorEnvelope;
      409: ErrorEnvelope;
      422: ErrorEnvelope;
      503: ErrorEnvelope;
    };
  };
  "GET /auth/me": {
    answers: {
      200: Me;
      401: ErrorEnvelope;
      403: ErrorEnvelope;
      422: ErrorEnvelope;
      503: ErrorEnvelope;
    };
  };
  "GET /balance-snapshots": {
    query: { account_id?: string; asset_id?: string; date?: BusinessDate; purpose?: SnapshotPurposeInput };
    answers: {
      200: BalanceSnapshot[];
      401: ErrorEnvelope;
      403: ErrorEnvelope;
      422: ErrorEnvelope;
      503: ErrorEnvelope;
    };
  };
  "POST /balance-snapshots": {
    body: SnapshotRequest;
    answers: {
      201: BalanceSnapshot;
      401: ErrorEnvelope;
      403: ErrorEnvelope;
      404: ErrorEnvelope;
      409: ErrorEnvelope;
      422: ErrorEnvelope;
      503: ErrorEnvelope;
    };
  };
  "GET /countries": {
    answers: {
      200: Country[];
      401: ErrorEnvelope;
      403: ErrorEnvelope;
      422: ErrorEnvelope;
      503: ErrorEnvelope;
    };
  };
  "GET /currencies": {
    answers: {
      200: Currency[];
      401: ErrorEnvelope;
      403: ErrorEnvelope;
      422: ErrorEnvelope;
      503: ErrorEnvelope;
    };
  };
  "GET /imports": {
    query: { account_id?: string; stage?: ImportStageInput; order?: SortOrder; limit?: number; cursor?: string };
    answers: {
      200: Page_Import_;
      401: ErrorEnvelope;
      403: ErrorEnvelope;
      422: ErrorEnvelope;
      503: ErrorEnvelope;
    };
  };
  "POST /imports": {
    headers: { "Idempotency-Key"?: string };
    body: { account_id?: string | null; file: Uint8Array; language?: string | null };
    answers: {
      202: ImportAccepted;
      400: ErrorEnvelope;
      401: ErrorEnvelope;
      403: ErrorEnvelope;
      404: ErrorEnvelope;
      409: ErrorEnvelope;
      413: ErrorEnvelope;
      422: ErrorEnvelope;
      503: ErrorEnvelope;
    };
  };
  "GET /imports/{import_id}": {
    path: { import_id: string };
    answers: {
      200: Import;
      401: ErrorEnvelope;
      403: ErrorEnvelope;
      404: ErrorEnvelope;
      422: ErrorEnvelope;
      503: ErrorEnvelope;
    };
  };
  "POST /imports/{import_id}/commit": {
    path: { import_id: string };
    headers: { "Idempotency-Key"?: string };
    body: CommitRequest;
    answers: {
      200: Committed;
      401: ErrorEnvelope;
      403: ErrorEnvelope;
      404: ErrorEnvelope;
      409: ErrorEnvelope;
      422: ErrorEnvelope;
      503: ErrorEnvelope;
    };
  };
  "GET /imports/{import_id}/file": {
    path: { import_id: string };
    answers: {
      200: Uint8Array;
      401: ErrorEnvelope;
      403: ErrorEnvelope;
      404: ErrorEnvelope;
      409: ErrorEnvelope;
      422: ErrorEnvelope;
      503: ErrorEnvelope;
    };
  };
  "GET /imports/{import_id}/items": {
    path: { import_id: string };
    query: { kind?: "operation" | "balance_snapshot" | "contract_terms" | "unclassified"; status?: ItemStatusInput; limit?: number; cursor?: string };
    answers: {
      200: Page_Item_;
      401: ErrorEnvelope;
      403: ErrorEnvelope;
      404: ErrorEnvelope;
      422: ErrorEnvelope;
      503: ErrorEnvelope;
    };
  };
  "PATCH /imports/{import_id}/items/{item_id}": {
    path: { import_id: string; item_id: string };
    body: ItemChange;
    answers: {
      200: ReviewedItem;
      401: ErrorEnvelope;
      403: ErrorEnvelope;
      404: ErrorEnvelope;
      409: ErrorEnvelope;
      422: ErrorEnvelope;
      503: ErrorEnvelope;
    };
  };
  "POST /imports/{import_id}/reextract": {
    path: { import_id: string };
    body: ReextractRequest;
    answers: {
      202: ImportAccepted;
      401: ErrorEnvelope;
      403: ErrorEnvelope;
      404: ErrorEnvelope;
      409: ErrorEnvelope;
      422: ErrorEnvelope;
      503: ErrorEnvelope;
    };
  };
  "GET /institutions": {
    query: { country?: string; type?: InstitutionTypeInput };
    answers: {
      200: Institution[];
      401: ErrorEnvelope;
      403: ErrorEnvelope;
      422: ErrorEnvelope;
      503: ErrorEnvelope;
    };
  };
  "POST /institutions": {
    body: NewInstitution;
    answers: {
      201: Institution;
      401: ErrorEnvelope;
      403: ErrorEnvelope;
      422: ErrorEnvelope;
      503: ErrorEnvelope;
    };
  };
  "GET /institutions/{institution_id}": {
    path: { institution_id: string };
    answers: {
      200: Institution;
      401: ErrorEnvelope;
      403: ErrorEnvelope;
      404: ErrorEnvelope;
      422: ErrorEnvelope;
      503: ErrorEnvelope;
    };
  };
  "PATCH /institutions/{institution_id}": {
    path: { institution_id: string };
    body: InstitutionChanges;
    answers: {
      200: Institution;
      401: ErrorEnvelope;
      403: ErrorEnvelope;
      404: ErrorEnvelope;
      422: ErrorEnvelope;
      503: ErrorEnvelope;
    };
  };
  "GET /lots": {
    query: { as_of: BusinessDate; asset_id: string; account_id?: string; limit?: number; cursor?: string };
    answers: {
      200: Page_LotHolding_;
      401: ErrorEnvelope;
      403: ErrorEnvelope;
      422: ErrorEnvelope;
      503: ErrorEnvelope;
    };
  };
  "GET /operations": {
    query: { account_id?: string; asset_id?: string; lot_id?: string; type?: OperationTypeInput; from_date?: BusinessDate; to_date?: BusinessDate; include_voided?: boolean; order?: SortOrder; limit?: number; cursor?: string };
    answers: {
      200: Page_Operation_;
      401: ErrorEnvelope;
      403: ErrorEnvelope;
      422: ErrorEnvelope;
      503: ErrorEnvelope;
    };
  };
  "POST /operations": {
    headers: { "Idempotency-Key"?: string };
    body: CashInRequest | CashOutRequest | TransferRequest | FxRequest | BuyRequest | SellRequest | InterestRequest | DividendRequest | FeeRequest | TaxWithheldRequest | RestrictRequest | ReleaseRequest;
    answers: {
      201: Operation;
      401: ErrorEnvelope;
      403: ErrorEnvelope;
      404: ErrorEnvelope;
      409: ErrorEnvelope;
      422: ErrorEnvelope;
      503: ErrorEnvelope;
    };
  };
  "GET /operations/{operation_id}": {
    path: { operation_id: string };
    answers: {
      200: OperationDetail;
      401: ErrorEnvelope;
      403: ErrorEnvelope;
      404: ErrorEnvelope;
      422: ErrorEnvelope;
      503: ErrorEnvelope;
    };
  };
  "POST /operations/{operation_id}/corrections": {
    path: { operation_id: string };
    headers: { "Idempotency-Key"?: string };
    body: CorrectionRequest;
    answers: {
      201: Correction;
      401: ErrorEnvelope;
      403: ErrorEnvelope;
      404: ErrorEnvelope;
      409: ErrorEnvelope;
      422: ErrorEnvelope;
      503: ErrorEnvelope;
    };
  };
  "GET /portfolio/summary": {
    query: { as_of: BusinessDate; currency?: string; group_by?: GroupBy; holdings?: boolean };
    answers: {
      200: PortfolioSummary;
      401: ErrorEnvelope;
      403: ErrorEnvelope;
      422: ErrorEnvelope;
      503: ErrorEnvelope;
    };
  };
  "GET /positions": {
    query: { as_of: BusinessDate; account_id?: string; asset_id?: string };
    answers: {
      200: Positions;
      401: ErrorEnvelope;
      403: ErrorEnvelope;
      422: ErrorEnvelope;
      503: ErrorEnvelope;
    };
  };
  "GET /quotes": {
    query: { asset_id?: string; quote_currency?: string; from_date?: BusinessDate; to_date?: BusinessDate };
    answers: {
      200: Quote[];
      401: ErrorEnvelope;
      403: ErrorEnvelope;
      422: ErrorEnvelope;
      503: ErrorEnvelope;
    };
  };
  "POST /quotes": {
    body: QuoteRequest;
    answers: {
      201: Quote;
      401: ErrorEnvelope;
      403: ErrorEnvelope;
      404: ErrorEnvelope;
      422: ErrorEnvelope;
      503: ErrorEnvelope;
    };
  };
  "GET /settings": {
    answers: {
      200: Settings;
      401: ErrorEnvelope;
      403: ErrorEnvelope;
      422: ErrorEnvelope;
      503: ErrorEnvelope;
    };
  };
  "PATCH /settings": {
    body: SettingsChanges;
    answers: {
      200: Settings;
      401: ErrorEnvelope;
      403: ErrorEnvelope;
      422: ErrorEnvelope;
      503: ErrorEnvelope;
    };
  };
  "GET /health/ready": {
    answers: {
      200: unknown;
    };
  };
}
