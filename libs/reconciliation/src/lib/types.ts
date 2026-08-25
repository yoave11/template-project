/**
 * Shared vocabulary for the reconciliation pipeline.
 *
 * Every wei-scale and block-scale value is a string. Real data overflows
 * `Number.MAX_SAFE_INTEGER` — the eight transactions of the example wallet sum to a gas total of
 * 12253009094761515 — so converting to `number` silently drifts. Comparisons use `BigInt`.
 */

/** The repairs Agent 2 knows how to perform. Named by the task specification. */
export type FixAction =
  | 'insert_missing_tx'
  | 'delete_duplicate'
  | 'correct_value';

export type ReconciliationStatus =
  | 'consistent'
  | 'data_discrepancy'
  | 'code_bug'
  | 'expected_divergence';

/** A single repair Agent 1 believes the stored data needs. */
export type DataFix = {
  action: FixAction;
  hash: string;
  /** Only meaningful for `correct_value`. */
  field?: string;
  reason: string;
};

/** A defect Agent 1 located in our own source, handed to Agent 3. */
export type CodeFix = {
  file: string;
  rootCause: string;
  suggestedFix: string;
};

/** Agent 1's output. Enforced by tool schema rather than requested in prose. */
export type Verdict = {
  syncId: number;
  address: string;
  status: ReconciliationStatus;
  explanation: string;
  evidence: string[];
  dataFixes: DataFix[];
  codeFix: CodeFix | null;
};

/** Agent 2's confirmation of one applied repair. */
export type AppliedAction = {
  syncId: number;
  action: FixAction;
  details: string;
};

/** Agent 3's output. */
export type PullRequest = {
  url: string;
  summary: string;
};

/** Check A — set comparison between stored transactions and the chain. */
export type CheckAResult = {
  chainCount: number;
  storedCount: number;
  missingFromDb: string[];
  extraInDb: Array<{ hash: string; blockNumber: string }>;
  fieldMismatches: Array<{
    hash: string;
    field: string;
    stored: string;
    chain: string;
  }>;
};

export type BalanceClassification = 'consistent' | 'expected' | 'suspicious';

/** Check B — whether the stored transactions can account for the stored balance. */
export type CheckBResult = {
  computedFromTransactions: string;
  storedBalanceWei: string;
  driftWei: string;
  /** Populated when a gap is explainable rather than faulty. Empty means unexplained. */
  expectedDivergenceReasons: string[];
  classification: BalanceClassification;
};

export type EvidenceSummary = {
  id: number;
  address: string;
  startBlock: string;
  endBlock: string;
  balanceWei: string;
  balanceBlock: string;
};

/**
 * Everything the Detective is given. Computed deterministically before any model runs, because
 * a model diffing 78-digit integers can be wrong and Agent 2 writes the result to a financial
 * table.
 */
export type EvidenceBundle = {
  sync: EvidenceSummary;
  checkA: CheckAResult;
  checkB: CheckBResult;
  /** Read by the agent, not a comment — the bundle is serialised to JSON before it is seen. */
  untrustedDataWarning: string;
};

/** The Supervisor's return value, the persisted audit row, and the response body. */
export type ReconciliationResult = {
  id: number;
  syncId: number;
  address: string;
  status: ReconciliationStatus;
  explanation: string;
  actions: AppliedAction[];
  pullRequest: PullRequest | null;
};
