import request from 'supertest';
import {
  sequelize,
  SyncModel,
  SyncTransactionModel,
  TransactionModel,
} from '@bismarck/database';
import {
  EtherscanClient,
  EtherscanError,
  EtherscanTransaction,
} from '@bismarck/ethereum';
import { createApp } from '../server';

const WALLET = '0x613700baf1481f3781a6b3ec9e44a4585f89dfbc';
const COUNTERPARTY = '0x3cd751e6b0078be393132286c442345e5dc49699';
const BALANCE_WEI = '526758870078514';
const CHAIN_HEAD = 25831026;

const etherscanClient = {
  fetchBalance: jest.fn(),
  fetchBlockNumber: jest.fn(),
  fetchNormalTransactions: jest.fn(),
} as unknown as jest.Mocked<EtherscanClient>;

const app = createApp({ etherscanClient });

const buildTransaction = (
  overrides: Partial<EtherscanTransaction> = {}
): EtherscanTransaction => ({
  blockNumber: '15140682',
  blockHash: '0x64294f',
  timeStamp: '1657800816',
  hash: '0xaaa1',
  nonce: '8382370',
  transactionIndex: '10',
  from: COUNTERPARTY,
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

const startSync = (body: Record<string, unknown>) =>
  request(app).post('/start_sync').send(body);

const syncWallet = (transactions: EtherscanTransaction[], startBlock = 0, endBlock = 99999999) => {
  etherscanClient.fetchNormalTransactions.mockResolvedValue(transactions);

  return startSync({
    address: WALLET,
    start_block: String(startBlock),
    end_block: String(endBlock),
  });
};

beforeAll(async () => {
  await sequelize.authenticate();
  await sequelize.sync({ force: true });
});

afterAll(async () => {
  await sequelize.close();
});

beforeEach(async () => {
  await SyncTransactionModel.destroy({ where: {} });
  await TransactionModel.destroy({ where: {} });
  await SyncModel.destroy({ where: {} });

  jest.clearAllMocks();
  etherscanClient.fetchBalance.mockResolvedValue(BALANCE_WEI);
  etherscanClient.fetchBlockNumber.mockResolvedValue(CHAIN_HEAD);
  etherscanClient.fetchNormalTransactions.mockResolvedValue([]);
});

describe('POST /start_sync', () => {
  it('persists transactions, the sync and their links', async () => {
    const response = await syncWallet([
      buildTransaction({ hash: '0xaaa1' }),
      buildTransaction({ hash: '0xaaa2', from: WALLET, to: COUNTERPARTY }),
    ]);

    expect(response.status).toBe(200);
    expect(response.body.message).toBe(`Sync completed for wallet ${WALLET}`);

    expect(await TransactionModel.count()).toBe(2);
    expect(await SyncModel.count()).toBe(1);
    expect(await SyncTransactionModel.count()).toBe(2);
  });

  it('stores the balance snapshot alongside the block it was read at', async () => {
    await syncWallet([]);

    const sync = await SyncModel.findOne({ where: { address: WALLET } });
    expect(sync?.balanceWei).toBe(BALANCE_WEI);
    expect(sync?.balanceBlock).toBe(String(CHAIN_HEAD));
    expect(sync?.startBlock).toBe('0');
    expect(sync?.endBlock).toBe('99999999');
  });

  it('lowercases a checksummed address before storing it', async () => {
    etherscanClient.fetchNormalTransactions.mockResolvedValue([]);

    const response = await startSync({
      address: WALLET.toUpperCase().replace('0X', '0x'),
      start_block: '0',
      end_block: '100',
    });

    expect(response.status).toBe(200);
    expect(response.body.message).toBe(`Sync completed for wallet ${WALLET}`);
    expect(await SyncModel.count({ where: { address: WALLET } })).toBe(1);
  });

  it('maps Etherscan fields onto the stored row', async () => {
    await syncWallet([
      buildTransaction({
        hash: '0xmapped',
        isError: '1',
        methodId: '0x0f4d14e9',
        functionName: 'depositEth(uint256 _requestId)',
      }),
    ]);

    const stored = await TransactionModel.findOne({ where: { hash: '0xmapped' } });
    expect(stored?.fromAddress).toBe(COUNTERPARTY);
    expect(stored?.toAddress).toBe(WALLET);
    expect(stored?.value).toBe('18461340000000000');
    expect(stored?.blockNumber).toBe('15140682');
    expect(stored?.isError).toBe(true);
    expect(stored?.methodId).toBe('0x0f4d14e9');
    expect(stored?.functionName).toBe('depositEth(uint256 _requestId)');
    // 1657800816 seconds since the epoch.
    expect(stored?.timestamp.toISOString()).toBe('2022-07-14T12:13:36.000Z');
  });

  it('stores a null recipient for a contract-creation transaction', async () => {
    await syncWallet([buildTransaction({ hash: '0xcreate', from: WALLET, to: '' })]);

    const stored = await TransactionModel.findOne({ where: { hash: '0xcreate' } });
    expect(stored?.toAddress).toBeNull();
  });

  it('deduplicates a hash repeated within one fetch', async () => {
    await syncWallet([
      buildTransaction({ hash: '0xdupe' }),
      buildTransaction({ hash: '0xdupe' }),
    ]);

    expect(await TransactionModel.count()).toBe(1);
    expect(await SyncTransactionModel.count()).toBe(1);
  });

  it('does not duplicate transaction rows when block ranges overlap', async () => {
    const shared = buildTransaction({ hash: '0xshared' });

    await syncWallet([shared], 0, 16000000);
    await syncWallet([shared, buildTransaction({ hash: '0xlater' })], 15000000, 99999999);

    expect(await TransactionModel.count()).toBe(2);
    expect(await SyncModel.count()).toBe(2);
    // The shared transaction is linked to both syncs; the later one to a single sync.
    expect(await SyncTransactionModel.count()).toBe(3);
  });

  it('preserves wei-scale values exactly', async () => {
    const hugeValue = '115792089237316195423570985008687907853269984665640564039457584007913129639935';
    etherscanClient.fetchBalance.mockResolvedValue(hugeValue);

    await syncWallet([buildTransaction({ hash: '0xhuge', value: hugeValue })]);

    const stored = await TransactionModel.findOne({ where: { hash: '0xhuge' } });
    const sync = await SyncModel.findOne({ where: { address: WALLET } });
    expect(stored?.value).toBe(hugeValue);
    expect(sync?.balanceWei).toBe(hugeValue);
  });

  it('rejects a malformed address with 400', async () => {
    const response = await startSync({
      address: '0xdeadbeef',
      start_block: '0',
      end_block: '1',
    });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe('Validation failed');
    expect(etherscanClient.fetchBalance).not.toHaveBeenCalled();
  });

  it('rejects a negative block with 400', async () => {
    const response = await startSync({ address: WALLET, start_block: '-1', end_block: '5' });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe('Validation failed');
  });

  it('rejects an inverted block range with 400', async () => {
    const response = await startSync({
      address: WALLET,
      start_block: '500',
      end_block: '100',
    });

    expect(response.status).toBe(400);
    expect(response.body.details[0].message).toBe(
      'end_block must be greater than or equal to start_block'
    );
  });

  it('returns 502 when Etherscan fails', async () => {
    etherscanClient.fetchNormalTransactions.mockRejectedValue(
      new EtherscanError('Etherscan request failed: Invalid API Key', '0', 'Invalid API Key')
    );

    const response = await startSync({
      address: WALLET,
      start_block: '0',
      end_block: '1',
    });

    expect(response.status).toBe(502);
    expect(response.body.error).toBe('Upstream Etherscan request failed');
    expect(response.body.details).toBe('Invalid API Key');
  });

  it('writes nothing when the sync fails', async () => {
    etherscanClient.fetchBalance.mockRejectedValue(
      new EtherscanError('boom', '0', 'boom')
    );

    await startSync({ address: WALLET, start_block: '0', end_block: '1' });

    expect(await SyncModel.count()).toBe(0);
    expect(await TransactionModel.count()).toBe(0);
  });
});

describe('GET /transactions', () => {
  it('returns transactions on both sides of the transfer with every block range', async () => {
    await syncWallet(
      [
        buildTransaction({ hash: '0xin', timeStamp: '1657800816' }),
        buildTransaction({
          hash: '0xout',
          from: WALLET,
          to: COUNTERPARTY,
          timeStamp: '1659698642',
        }),
      ],
      0,
      16000000
    );
    await syncWallet([], 16000000, 99999999);

    const response = await request(app).get(`/transactions?address=${WALLET}`);

    expect(response.status).toBe(200);
    expect(response.body.transactions).toHaveLength(2);
    // Newest first.
    expect(response.body.transactions[0].hash).toBe('0xout');
    expect(response.body.transactions[0].from).toBe(WALLET);
    expect(response.body.transactions[1].to).toBe(WALLET);
    expect(response.body.transactions[0].value).toBe('18461340000000000');

    expect(response.body.block_ranges).toHaveLength(2);
    expect(response.body.block_ranges[0]).toMatchObject({
      start_block: '0',
      end_block: '16000000',
    });
    expect(response.body.block_ranges[1]).toMatchObject({
      start_block: '16000000',
      end_block: '99999999',
    });
  });

  it('returns empty arrays for an address that was never synced', async () => {
    const response = await request(app).get(
      '/transactions?address=0x1111111111111111111111111111111111111111'
    );

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ transactions: [], block_ranges: [] });
  });

  it('honours limit and offset', async () => {
    await syncWallet([
      buildTransaction({ hash: '0xone', timeStamp: '1657800816' }),
      buildTransaction({ hash: '0xtwo', timeStamp: '1659698642' }),
      buildTransaction({ hash: '0xthree', timeStamp: '1669698642' }),
    ]);

    const response = await request(app).get(
      `/transactions?address=${WALLET}&limit=1&offset=1`
    );

    expect(response.status).toBe(200);
    expect(response.body.transactions).toHaveLength(1);
    expect(response.body.transactions[0].hash).toBe('0xtwo');
  });

  it('rejects a malformed address with 400', async () => {
    const response = await request(app).get('/transactions?address=nonsense');

    expect(response.status).toBe(400);
    expect(response.body.error).toBe('Validation failed');
  });
});

describe('GET /balance', () => {
  it('returns the newest snapshot by chain head', async () => {
    etherscanClient.fetchBlockNumber.mockResolvedValue(25000000);
    etherscanClient.fetchBalance.mockResolvedValue('111');
    await syncWallet([]);

    etherscanClient.fetchBlockNumber.mockResolvedValue(25831026);
    etherscanClient.fetchBalance.mockResolvedValue('222');
    await syncWallet([]);

    const response = await request(app).get(`/balance?address=${WALLET}`);

    expect(response.status).toBe(200);
    expect(response.body.address).toBe(WALLET);
    expect(response.body.balance_wei).toBe('222');
    expect(response.body.balance_block).toBe('25831026');
    expect(response.body.synced_at).toBeDefined();
  });

  it('returns 404 for a wallet that was never synced', async () => {
    const response = await request(app).get(
      '/balance?address=0x2222222222222222222222222222222222222222'
    );

    expect(response.status).toBe(404);
    expect(response.body.error).toContain('No balance stored for wallet');
  });

  it('rejects a malformed address with 400', async () => {
    const response = await request(app).get('/balance?address=0xdeadbeef');

    expect(response.status).toBe(400);
    expect(response.body.error).toBe('Validation failed');
  });
});
