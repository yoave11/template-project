import { QueryTypes } from 'sequelize';
import { sequelize, SyncModel } from '@bismarck/database';
import { EtherscanClient } from '@bismarck/ethereum';
import { BalanceClassification, CheckBResult } from '../types';

type ComputedRow = { computed: string };

/**
 * The balance identity, evaluated entirely in PostgreSQL.
 *
 * `inflow − outflow − gas`. The arithmetic stays in `NUMERIC(78,0)` rather than moving into
 * JavaScript because real values overflow `Number.MAX_SAFE_INTEGER`: for the example wallet the
 * gas total alone is 12253009094761515, and computing this in `number` returns a result two wei
 * off. Gas is charged to the sender only, hence the `fromAddress` filter on that term.
 */
const COMPUTED_BALANCE_SQL = `
  WITH t AS (
    SELECT tx.*
      FROM transactions tx
      JOIN sync_transactions st ON st."transactionId" = tx.id
     WHERE st."syncId" = :syncId
  )
  SELECT COALESCE(SUM(value) FILTER (WHERE "toAddress" = :address), 0)
       - COALESCE(SUM(value) FILTER (WHERE "fromAddress" = :address), 0)
       - COALESCE(SUM("gasUsed" * "gasPrice") FILTER (WHERE "fromAddress" = :address), 0)
         AS computed
    FROM t;
`;

/**
 * Names every reason the stored transactions are not expected to account for the stored balance.
 *
 * An empty list is the only interesting case. A balance gap is normal for most wallets, and
 * treating every gap as a fault would have the Detective rediscover "internal transactions exist"
 * on every run and conclude nothing actionable.
 */
const collectDivergenceReasons = async (
  client: EtherscanClient,
  sync: SyncModel,
): Promise<string[]> => {
  const reasons: string[] = [];

  if (BigInt(sync.startBlock) > 0n) {
    reasons.push(
      `startBlock ${sync.startBlock} is above genesis, so the range has no opening balance`,
    );
  }

  if (BigInt(sync.endBlock) < BigInt(sync.balanceBlock)) {
    reasons.push(
      `endBlock ${sync.endBlock} is below balanceBlock ${sync.balanceBlock}, so the balance ` +
        'includes transactions the range excludes',
    );
  }

  const [internalCount, withdrawalCount] = await Promise.all([
    client.fetchInternalTransactionCount(
      sync.address,
      Number(sync.startBlock),
      Number(sync.endBlock),
    ),
    client.fetchBeaconWithdrawalCount(sync.address),
  ]);

  if (internalCount > 0) {
    reasons.push(
      'wallet has internal transactions, which move value invisibly to txlist',
    );
  }

  if (withdrawalCount > 0) {
    reasons.push(
      'wallet has beacon withdrawals, which credit it without being transactions',
    );
  }

  return reasons;
};

const classify = (drift: bigint, reasons: string[]): BalanceClassification => {
  if (reasons.length > 0) {
    return 'expected';
  }

  return drift === 0n ? 'consistent' : 'suspicious';
};

/** Check B — whether the stored transactions can account for the stored balance, and if not, why. */
export const analyseBalance = async (
  client: EtherscanClient,
  sync: SyncModel,
): Promise<CheckBResult> => {
  const [row] = await sequelize.query<ComputedRow>(COMPUTED_BALANCE_SQL, {
    replacements: { syncId: sync.id, address: sync.address },
    type: QueryTypes.SELECT,
  });

  const computed = BigInt(row.computed);
  const drift = computed - BigInt(sync.balanceWei);
  const expectedDivergenceReasons = await collectDivergenceReasons(
    client,
    sync,
  );

  return {
    computedFromTransactions: computed.toString(),
    storedBalanceWei: sync.balanceWei,
    driftWei: drift.toString(),
    expectedDivergenceReasons,
    classification: classify(drift, expectedDivergenceReasons),
  };
};
