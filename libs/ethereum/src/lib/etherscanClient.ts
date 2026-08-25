import { EtherscanError } from './errors';
import {
  EtherscanClientConfig,
  EtherscanProxyResponse,
  EtherscanResponse,
  EtherscanTransaction,
} from './types';

/** Etherscan returns this with `status: '0'` for an empty range. It is not an error. */
const NO_TRANSACTIONS_MESSAGE = 'No transactions found';

/** Etherscan caps a single query at 10,000 rows. */
const MAX_PAGE_SIZE = 10000;

/** The free tier reports a limit of 3 requests per second. */
const DEFAULT_PAGE_DELAY_MS = 350;

const MAX_ATTEMPTS = 4;
const DEFAULT_RETRY_BASE_DELAY_MS = 250;

/**
 * Rate limiting arrives as HTTP 200 with `status: '0'`, so it is invisible to the HTTP-status
 * check and has to be matched on the message. It is transient, and therefore retried.
 */
const RATE_LIMIT_PATTERN = /rate limit/i;
const DEFAULT_RATE_LIMIT_DELAY_MS = 1200;

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

const isRetryableStatus = (status: number): boolean => status === 429 || status >= 500;

const buildUrl = (config: EtherscanClientConfig, params: Record<string, string>): string => {
  const query = new URLSearchParams({
    ...params,
    chainid: String(config.chainId),
    apikey: config.apiKey,
  });

  return `${config.baseUrl}?${query.toString()}`;
};

/**
 * Accepts the Etherscan envelope, treating an empty transaction list as success.
 * Any other `status: '0'` is a genuine upstream failure.
 */
const assertEtherscanOk = <TResult>(
  payload: EtherscanResponse<TResult>
): EtherscanResponse<TResult> => {
  if (payload.status === '1' || payload.message === NO_TRANSACTIONS_MESSAGE) {
    return payload;
  }

  const detail = typeof payload.result === 'string' ? payload.result : payload.message;
  throw new EtherscanError(`Etherscan request failed: ${detail}`, payload.status, detail);
};

const readTransactions = (
  payload: EtherscanResponse<EtherscanTransaction[] | string>
): EtherscanTransaction[] => (Array.isArray(payload.result) ? payload.result : []);

const isRateLimited = (payload: unknown): boolean => {
  if (!payload || typeof payload !== 'object') {
    return false;
  }

  const envelope = payload as Partial<EtherscanResponse<unknown>>;

  if (envelope.status !== '0') {
    return false;
  }

  const detail =
    typeof envelope.result === 'string' ? envelope.result : envelope.message ?? '';

  return RATE_LIMIT_PATTERN.test(detail);
};

export class EtherscanClient {
  private readonly config: EtherscanClientConfig;
  private readonly pageDelayMs: number;
  private readonly retryBaseDelayMs: number;
  private readonly rateLimitDelayMs: number;

  constructor(config: EtherscanClientConfig) {
    this.config = config;
    this.pageDelayMs = config.pageDelayMs ?? DEFAULT_PAGE_DELAY_MS;
    this.retryBaseDelayMs = config.retryBaseDelayMs ?? DEFAULT_RETRY_BASE_DELAY_MS;
    this.rateLimitDelayMs = config.rateLimitDelayMs ?? DEFAULT_RATE_LIMIT_DELAY_MS;
  }

  /**
   * Fetches normal (non-internal) transactions across the whole block range.
   *
   * Etherscan's page-offset pagination is unreliable past 10,000 rows, so this walks
   * `startblock` forward to the last block seen instead of incrementing `page`. That can return
   * a block's transactions twice when a page boundary splits it, so results are keyed by hash.
   */
  async fetchNormalTransactions(
    address: string,
    startBlock: number,
    endBlock: number
  ): Promise<EtherscanTransaction[]> {
    const byHash = new Map<string, EtherscanTransaction>();
    let cursor = startBlock;
    let requests = 0;

    while (cursor <= endBlock) {
      if (requests > 0) {
        await sleep(this.pageDelayMs);
      }

      const payload = assertEtherscanOk(
        await this.requestEtherscan<EtherscanTransaction[] | string>({
          module: 'account',
          action: 'txlist',
          address,
          startblock: String(cursor),
          endblock: String(endBlock),
          page: '1',
          offset: String(MAX_PAGE_SIZE),
          sort: 'asc',
        })
      );

      const batch = readTransactions(payload);
      requests += 1;

      batch.forEach((transaction) => byHash.set(transaction.hash, transaction));

      if (batch.length < MAX_PAGE_SIZE) {
        break;
      }

      const lastBlock = Number(batch[batch.length - 1].blockNumber);

      // A full page that does not advance the cursor means a single block holds more than
      // MAX_PAGE_SIZE transactions for this address. Continuing would loop forever.
      if (lastBlock <= cursor) {
        break;
      }

      cursor = lastBlock;
    }

    return [...byHash.values()];
  }

  /**
   * Counts internal transactions in a range, capped at one.
   *
   * Reconciliation only needs to know whether any exist: internal value transfer is invisible to
   * `txlist`, so a wallet that has any cannot have its balance explained by normal transactions
   * alone, and a balance gap there is expected rather than a fault.
   */
  async fetchInternalTransactionCount(
    address: string,
    startBlock: number,
    endBlock: number
  ): Promise<number> {
    const payload = assertEtherscanOk(
      await this.requestEtherscan<EtherscanTransaction[] | string>({
        module: 'account',
        action: 'txlistinternal',
        address,
        startblock: String(startBlock),
        endblock: String(endBlock),
        page: '1',
        offset: '1',
        sort: 'asc',
      })
    );

    return readTransactions(payload).length;
  }

  /**
   * Counts beacon-chain withdrawals, capped at one.
   *
   * Withdrawals credit a wallet without being transactions at all, so like internal transfers they
   * explain a balance gap. Returns `0` rather than throwing when the endpoint is unavailable: a
   * missing suppressor should suppress nothing, not fail the whole reconciliation.
   */
  async fetchBeaconWithdrawalCount(address: string): Promise<number> {
    try {
      const payload = assertEtherscanOk(
        await this.requestEtherscan<unknown[] | string>({
          module: 'account',
          action: 'txsBeaconWithdrawal',
          address,
          page: '1',
          offset: '1',
          sort: 'asc',
        })
      );

      return Array.isArray(payload.result) ? payload.result.length : 0;
    } catch (error) {
      if (error instanceof EtherscanError) {
        return 0;
      }

      throw error;
    }
  }

  /** Returns the balance in wei. Etherscan only supports `tag=latest`, so this is chain head. */
  async fetchBalance(address: string): Promise<string> {
    const payload = assertEtherscanOk(
      await this.requestEtherscan<string>({
        module: 'account',
        action: 'balance',
        address,
        tag: 'latest',
      })
    );

    return payload.result;
  }

  /** Returns the current chain head, recorded so a stored balance says which block it came from. */
  async fetchBlockNumber(): Promise<number> {
    const payload = (await this.requestJson({
      module: 'proxy',
      action: 'eth_blockNumber',
    })) as EtherscanProxyResponse & Partial<EtherscanResponse<string>>;

    if (payload.status === '0' || payload.error || !payload.result) {
      const detail = payload.error?.message ?? payload.result ?? 'missing result';
      throw new EtherscanError(
        `Etherscan eth_blockNumber failed: ${detail}`,
        payload.status ?? 'PROXY',
        String(detail)
      );
    }

    const blockNumber = Number.parseInt(payload.result, 16);

    if (Number.isNaN(blockNumber)) {
      throw new EtherscanError(
        `Etherscan returned an unparseable block number: ${payload.result}`,
        'PROXY',
        payload.result
      );
    }

    return blockNumber;
  }

  private async requestEtherscan<TResult>(
    params: Record<string, string>
  ): Promise<EtherscanResponse<TResult>> {
    return (await this.requestJson(params)) as EtherscanResponse<TResult>;
  }

  private async requestJson(params: Record<string, string>): Promise<unknown> {
    const url = buildUrl(this.config, params);
    let lastFailure = 'unknown error';

    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      if (attempt > 0) {
        await sleep(this.retryBaseDelayMs * 2 ** (attempt - 1));
      }

      try {
        const response = await fetch(url, {
          signal: AbortSignal.timeout(this.config.timeoutMs),
        });

        if (response.ok) {
          const payload = await response.json();

          if (isRateLimited(payload)) {
            lastFailure = 'rate limit reached';
            await sleep(this.rateLimitDelayMs);
            continue;
          }

          return payload;
        }

        if (!isRetryableStatus(response.status)) {
          throw new EtherscanError(
            `Etherscan responded with HTTP ${response.status}`,
            String(response.status),
            response.statusText
          );
        }

        lastFailure = `HTTP ${response.status}`;
      } catch (error) {
        if (error instanceof EtherscanError) {
          throw error;
        }

        lastFailure = error instanceof Error ? error.message : String(error);
      }
    }

    throw new EtherscanError(
      `Etherscan request failed after ${MAX_ATTEMPTS} attempts: ${lastFailure}`,
      'NETWORK',
      lastFailure
    );
  }
}
