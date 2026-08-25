/**
 * Raised when an agent run fails in a way that is neither the caller's fault nor Etherscan's —
 * a missing verdict, a refusal, or an exhausted budget. Callers map this to HTTP 502.
 */
export class ReconciliationError extends Error {
  readonly detail: string;

  constructor(message: string, detail = '') {
    super(message);
    this.name = 'ReconciliationError';
    this.detail = detail;
  }
}

/** Raised when an agent exceeded its wall-clock budget. Callers map this to HTTP 504. */
export class ReconciliationTimeoutError extends ReconciliationError {
  constructor(agent: string, timeoutMs: number) {
    super(`${agent} exceeded its ${timeoutMs}ms budget`, agent);
    this.name = 'ReconciliationTimeoutError';
  }
}
