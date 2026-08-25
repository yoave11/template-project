import { SyncModel, TransactionModel } from '@bismarck/database';

/**
 * Responses use snake_case, matching the `start_block` / `end_block` request body.
 *
 * Wei-scale and block values stay as strings all the way out. `NUMERIC(78,0)` covers uint256 and
 * would lose precision the moment it touched a JavaScript number, so nothing here converts them.
 */
export const serializeTransaction = (transaction: TransactionModel) => ({
  hash: transaction.hash,
  timestamp: transaction.timestamp.toISOString(),
  from: transaction.fromAddress,
  to: transaction.toAddress,
  value: transaction.value,
  block_number: transaction.blockNumber,
  gas: transaction.gas,
  gas_price: transaction.gasPrice,
  gas_used: transaction.gasUsed,
  nonce: transaction.nonce,
  transaction_index: transaction.transactionIndex,
  is_error: transaction.isError,
  contract_address: transaction.contractAddress,
  method_id: transaction.methodId,
  function_name: transaction.functionName,
});

export const serializeBlockRange = (sync: SyncModel) => ({
  sync_id: sync.id,
  start_block: sync.startBlock,
  end_block: sync.endBlock,
  synced_at: sync.createdAt.toISOString(),
});

export const serializeBalance = (sync: SyncModel) => ({
  address: sync.address,
  balance_wei: sync.balanceWei,
  /** The block the balance was read at — chain head at sync time, not `end_block`. */
  balance_block: sync.balanceBlock,
  sync_id: sync.id,
  synced_at: sync.createdAt.toISOString(),
});
