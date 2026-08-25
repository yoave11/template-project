/** Raw `account/txlist` row as returned by the Etherscan V2 API. Every field is a string. */
export type EtherscanTransaction = {
  blockNumber: string;
  blockHash: string;
  timeStamp: string;
  hash: string;
  nonce: string;
  transactionIndex: string;
  from: string;
  to: string;
  value: string;
  gas: string;
  gasPrice: string;
  input: string;
  methodId: string;
  functionName: string;
  contractAddress: string;
  cumulativeGasUsed: string;
  txreceipt_status: string;
  gasUsed: string;
  confirmations: string;
  isError: string;
};

/** Standard Etherscan envelope. `status` is `'1'` on success and `'0'` otherwise. */
export type EtherscanResponse<TResult> = {
  status: string;
  message: string;
  result: TResult;
};

/** JSON-RPC envelope used by the `proxy` module, which has no `status` field. */
export type EtherscanProxyResponse = {
  jsonrpc: string;
  id: number;
  result?: string;
  error?: { code: number; message: string };
};

export type EtherscanClientConfig = {
  apiKey: string;
  baseUrl: string;
  chainId: number;
  timeoutMs: number;
  /** Spacing between pagination requests. Overridable so tests do not wait on real delays. */
  pageDelayMs?: number;
  retryBaseDelayMs?: number;
  rateLimitDelayMs?: number;
};
