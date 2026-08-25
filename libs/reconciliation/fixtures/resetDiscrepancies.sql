-- Reverses seedDiscrepancies.sql, restoring the wallet's most recent sync to the state the chain
-- reports. Resolves the sync the same way the seed does, never by a literal id.
--
-- Run: docker exec -i bismarck-postgres psql -U postgres -d bismarck < this-file

BEGIN;

-- Undo 2 — drop the fabricated row (its sync_transactions link cascades).
DELETE FROM transactions
 WHERE hash = '0xdead000000000000000000000000000000000000000000000000000000000001';

-- Undo 3 — remove the one-wei corruption. Guarded on the corrupted value so that running this
-- twice cannot subtract a second wei from a correct row.
UPDATE transactions SET value = value - 1
 WHERE hash = '0x4128f188bfb8136b6a12f8daf06cabf04b7667c030acbff4ea478738d62b510c'
   AND value = 18461340000000001;

-- Undo 1 — restore the deleted transaction with the values Etherscan reports for it.
INSERT INTO transactions
  (hash, "blockNumber", "timestamp", "fromAddress", "toAddress", value,
   gas, "gasPrice", "gasUsed", nonce, "transactionIndex", "isError")
VALUES (
  '0x1700b50cec53d6804acb126529910869939110d8b37ff0fef9e3a3afef78cc36',
  15428318,
  to_timestamp(1661758967),
  '0x93f0fcd7aa9291efdeb3eb345424401a52cd7725',
  '0x613700baf1481f3781a6b3ec9e44a4585f89dfbc',
  42316423621188742,
  21000, 14449121061, 21000, 0, 0, false
)
ON CONFLICT (hash) DO NOTHING;

INSERT INTO sync_transactions ("syncId", "transactionId")
SELECT s.id, t.id
  FROM transactions t
  CROSS JOIN LATERAL (
    SELECT id FROM syncs
     WHERE address = '0x613700baf1481f3781a6b3ec9e44a4585f89dfbc'
     ORDER BY "balanceBlock" DESC, "createdAt" DESC
     LIMIT 1
  ) s
 WHERE t.hash = '0x1700b50cec53d6804acb126529910869939110d8b37ff0fef9e3a3afef78cc36'
ON CONFLICT DO NOTHING;

COMMIT;

-- Proof of restoration: computed must equal stored.
WITH s AS (
  SELECT id, address, "balanceWei" FROM syncs
   WHERE address = '0x613700baf1481f3781a6b3ec9e44a4585f89dfbc'
   ORDER BY "balanceBlock" DESC, "createdAt" DESC
   LIMIT 1
),
t AS (
  SELECT tx.* FROM transactions tx
    JOIN sync_transactions st ON st."transactionId" = tx.id
   WHERE st."syncId" = (SELECT id FROM s)
)
SELECT
  COALESCE(SUM(value) FILTER (WHERE "toAddress" = (SELECT address FROM s)), 0)
  - COALESCE(SUM(value) FILTER (WHERE "fromAddress" = (SELECT address FROM s)), 0)
  - COALESCE(SUM("gasUsed" * "gasPrice") FILTER (WHERE "fromAddress" = (SELECT address FROM s)), 0)
    AS computed,
  (SELECT "balanceWei" FROM s) AS stored
FROM t;
