import { EtherscanClient } from '../lib/etherscanClient';
import { EtherscanError } from '../lib/errors';
import { EtherscanClientConfig, EtherscanTransaction } from '../lib/types';

/** Delays are set to zero so the suite exercises the retry paths without waiting on them. */
const config: EtherscanClientConfig = {
  apiKey: 'test-key',
  baseUrl: 'https://api.etherscan.io/v2/api',
  chainId: 1,
  timeoutMs: 1000,
  pageDelayMs: 0,
  retryBaseDelayMs: 0,
  rateLimitDelayMs: 0,
};

const MAX_ATTEMPTS = 4;

const WALLET = '0x613700baf1481f3781a6b3ec9e44a4585f89dfbc';
const MAX_PAGE_SIZE = 10000;

const mockFetch = jest.fn();

const okResponse = (body: unknown) => ({
  ok: true,
  status: 200,
  statusText: 'OK',
  json: async () => body,
});

const errorResponse = (status: number) => ({
  ok: false,
  status,
  statusText: 'Server Error',
  json: async () => ({}),
});

const buildTransaction = (
  overrides: Partial<EtherscanTransaction> = {}
): EtherscanTransaction => ({
  blockNumber: '15140682',
  blockHash: '0x64294f',
  timeStamp: '1657800816',
  hash: '0x4128f188bfb8136b6a12f8daf06cabf04b7667c030acbff4ea478738d62b510c',
  nonce: '8382370',
  transactionIndex: '10',
  from: '0x3cd751e6b0078be393132286c442345e5dc49699',
  to: WALLET,
  value: '18461340000000000',
  gas: '21000',
  gasPrice: '20804205497',
  input: '0x',
  methodId: '0x',
  functionName: '',
  contractAddress: '',
  cumulativeGasUsed: '1520840',
  txreceipt_status: '1',
  gasUsed: '21000',
  confirmations: '10690302',
  isError: '0',
  ...overrides,
});

const requestedUrl = (callIndex: number): URL =>
  new URL(mockFetch.mock.calls[callIndex][0] as string);

let client: EtherscanClient;

beforeEach(() => {
  mockFetch.mockReset();
  global.fetch = mockFetch as unknown as typeof fetch;
  client = new EtherscanClient(config);
});

describe('EtherscanClient.fetchNormalTransactions', () => {
  it('returns parsed transactions on success', async () => {
    mockFetch.mockResolvedValueOnce(
      okResponse({ status: '1', message: 'OK', result: [buildTransaction()] })
    );

    const transactions = await client.fetchNormalTransactions(WALLET, 0, 99999999);

    expect(transactions).toHaveLength(1);
    expect(transactions[0].hash).toBe(
      '0x4128f188bfb8136b6a12f8daf06cabf04b7667c030acbff4ea478738d62b510c'
    );
    expect(transactions[0].value).toBe('18461340000000000');
  });

  it('sends the V2 chain id and the requested block range', async () => {
    mockFetch.mockResolvedValueOnce(
      okResponse({ status: '1', message: 'OK', result: [] })
    );

    await client.fetchNormalTransactions(WALLET, 15000000, 16000000);

    const url = requestedUrl(0);
    expect(url.searchParams.get('chainid')).toBe('1');
    expect(url.searchParams.get('action')).toBe('txlist');
    expect(url.searchParams.get('startblock')).toBe('15000000');
    expect(url.searchParams.get('endblock')).toBe('16000000');
    expect(url.searchParams.get('apikey')).toBe('test-key');
  });

  it('treats "No transactions found" as an empty result rather than an error', async () => {
    mockFetch.mockResolvedValueOnce(
      okResponse({ status: '0', message: 'No transactions found', result: [] })
    );

    await expect(client.fetchNormalTransactions(WALLET, 1, 2)).resolves.toEqual([]);
  });

  it('walks the block cursor forward and deduplicates a split block boundary', async () => {
    const firstPage = Array.from({ length: MAX_PAGE_SIZE }, (_, index) =>
      buildTransaction({ hash: `0xhash${index}`, blockNumber: String(1000 + index) })
    );
    const boundaryTransaction = firstPage[MAX_PAGE_SIZE - 1];

    mockFetch
      .mockResolvedValueOnce(okResponse({ status: '1', message: 'OK', result: firstPage }))
      .mockResolvedValueOnce(
        okResponse({
          status: '1',
          message: 'OK',
          // The boundary block is returned again by the follow-up request.
          result: [boundaryTransaction, buildTransaction({ hash: '0xlate', blockNumber: '99999' })],
        })
      );

    const transactions = await client.fetchNormalTransactions(WALLET, 0, 99999999);

    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(requestedUrl(0).searchParams.get('startblock')).toBe('0');
    expect(requestedUrl(1).searchParams.get('startblock')).toBe(
      boundaryTransaction.blockNumber
    );

    expect(transactions).toHaveLength(MAX_PAGE_SIZE + 1);
    expect(transactions.filter((tx) => tx.hash === boundaryTransaction.hash)).toHaveLength(1);
  });

  it('stops instead of looping when a full page does not advance the cursor', async () => {
    const stuckPage = Array.from({ length: MAX_PAGE_SIZE }, (_, index) =>
      buildTransaction({ hash: `0xstuck${index}`, blockNumber: '1000' })
    );

    mockFetch.mockResolvedValue(
      okResponse({ status: '1', message: 'OK', result: stuckPage })
    );

    const transactions = await client.fetchNormalTransactions(WALLET, 1000, 99999999);

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(transactions).toHaveLength(MAX_PAGE_SIZE);
  });

  it('raises EtherscanError for a genuine API failure', async () => {
    mockFetch.mockResolvedValue(
      okResponse({ status: '0', message: 'NOTOK', result: 'Invalid API Key' })
    );

    await expect(client.fetchNormalTransactions(WALLET, 0, 1)).rejects.toThrow(
      EtherscanError
    );
    await expect(client.fetchNormalTransactions(WALLET, 0, 1)).rejects.toThrow(
      'Invalid API Key'
    );
  });
});

describe('EtherscanClient.fetchBalance', () => {
  it('returns the balance in wei as a string', async () => {
    mockFetch.mockResolvedValueOnce(
      okResponse({ status: '1', message: 'OK', result: '526758870078514' })
    );

    await expect(client.fetchBalance(WALLET)).resolves.toBe('526758870078514');
    expect(requestedUrl(0).searchParams.get('tag')).toBe('latest');
  });

  it('raises EtherscanError when the API reports a failure', async () => {
    // Deliberately not a rate-limit message: those are retried rather than raised immediately.
    mockFetch.mockResolvedValueOnce(
      okResponse({ status: '0', message: 'NOTOK', result: 'Invalid API Key' })
    );

    await expect(client.fetchBalance(WALLET)).rejects.toThrow('Invalid API Key');
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
});

describe('EtherscanClient.fetchBlockNumber', () => {
  it('decodes the hex chain head', async () => {
    mockFetch.mockResolvedValueOnce(
      okResponse({ jsonrpc: '2.0', id: 1, result: '0x18a2672' })
    );

    await expect(client.fetchBlockNumber()).resolves.toBe(25831026);
  });

  it('raises EtherscanError for an unparseable result', async () => {
    mockFetch.mockResolvedValueOnce(
      okResponse({ jsonrpc: '2.0', id: 1, result: 'not-hex' })
    );

    await expect(client.fetchBlockNumber()).rejects.toThrow(EtherscanError);
  });

  it('raises EtherscanError when the proxy module returns an error envelope', async () => {
    mockFetch.mockResolvedValueOnce(
      okResponse({ status: '0', message: 'NOTOK', result: 'Invalid API Key' })
    );

    await expect(client.fetchBlockNumber()).rejects.toThrow(EtherscanError);
  });
});

describe('EtherscanClient retries', () => {
  it('retries a 5xx and succeeds', async () => {
    mockFetch
      .mockResolvedValueOnce(errorResponse(503))
      .mockResolvedValueOnce(
        okResponse({ status: '1', message: 'OK', result: '526758870078514' })
      );

    await expect(client.fetchBalance(WALLET)).resolves.toBe('526758870078514');
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('retries a network failure and gives up as EtherscanError', async () => {
    mockFetch.mockRejectedValue(new Error('socket hang up'));

    await expect(client.fetchBalance(WALLET)).rejects.toThrow(EtherscanError);
    expect(mockFetch).toHaveBeenCalledTimes(MAX_ATTEMPTS);
  });

  it('retries a rate limit, which arrives as HTTP 200 with status 0', async () => {
    mockFetch
      .mockResolvedValueOnce(
        okResponse({
          status: '0',
          message: 'NOTOK',
          result: 'Max calls per sec rate limit reached (3/sec)',
        })
      )
      .mockResolvedValueOnce(
        okResponse({ status: '1', message: 'OK', result: '526758870078514' })
      );

    await expect(client.fetchBalance(WALLET)).resolves.toBe('526758870078514');
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('gives up on a persistent rate limit as EtherscanError', async () => {
    mockFetch.mockResolvedValue(
      okResponse({
        status: '0',
        message: 'NOTOK',
        result: 'Max calls per sec rate limit reached (3/sec)',
      })
    );

    await expect(client.fetchBalance(WALLET)).rejects.toThrow(EtherscanError);
    expect(mockFetch).toHaveBeenCalledTimes(MAX_ATTEMPTS);
  });

  it('does not retry a non-retryable HTTP status', async () => {
    mockFetch.mockResolvedValue(errorResponse(400));

    await expect(client.fetchBalance(WALLET)).rejects.toThrow(EtherscanError);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
});
