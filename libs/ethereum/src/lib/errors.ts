/**
 * Raised when Etherscan reports a failure, or when the request cannot be completed.
 * Callers map this to HTTP 502, since the fault lies upstream rather than with the caller.
 */
export class EtherscanError extends Error {
  readonly status: string;
  readonly apiMessage: string;

  constructor(message: string, status: string, apiMessage: string) {
    super(message);
    this.name = 'EtherscanError';
    this.status = status;
    this.apiMessage = apiMessage;
  }
}
