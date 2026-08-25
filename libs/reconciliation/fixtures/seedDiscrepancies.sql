-- Seeds one of each discrepancy the pipeline knows how to repair, against the most recent sync of
-- the example wallet 0x613700baf1481f3781a6b3ec9e44a4585f89dfbc.
--
-- These cannot occur by accident: a correct fetcher writing to a correct database produces a clean
-- diff by construction. Check A findings exist only when something has already broken, which is
-- why they have to be created deliberately to exercise the pipeline.
--
-- The sync is resolved by the same ordering SyncRepository.findLatestBalance uses, never by a
-- literal id — re-running POST /start_sync issues a new id, and a hardcoded one would silently
-- seed against a sync that no longer exists.
--
-- Run:  docker exec -i bismarck-postgres psql -U postgres -d bismarck < this-file
-- Undo: resetDiscrepancies.sql

BEGIN;

CREATE TEMP VIEW target_sync AS
  SELECT id, address FROM syncs
   WHERE address = '0x613700baf1481f3781a6b3ec9e44a4585f89dfbc'
   ORDER BY "balanceBlock" DESC, "createdAt" DESC
   LIMIT 1;

-- 1. insert_missing_tx — remove a row the chain has. The sync_transactions link cascades.
DELETE FROM transactions
 WHERE hash = '0x1700b50cec53d6804acb126529910869939110d8b37ff0fef9e3a3afef78cc36';

-- 2. delete_duplicate — link a row the chain does not report for this range.
WITH ins AS (
  INSERT INTO transactions
    (hash, "blockNumber", "timestamp", "fromAddress", "toAddress", value, "gasUsed", "gasPrice")
  VALUES (
    '0xdead000000000000000000000000000000000000000000000000000000000001',
    99999998,
    NOW(),
    '0x613700baf1481f3781a6b3ec9e44a4585f89dfbc',
    '0x0000000000000000000000000000000000000000',
    0, 21000, 1000000000
  )
  RETURNING id
)
INSERT INTO sync_transactions ("syncId", "transactionId")
SELECT (SELECT id FROM target_sync), ins.id FROM ins;

-- 3. correct_value — corrupt one field by a single wei.
--    One wei is deliberate: it is the smallest possible drift, and it is exactly the magnitude a
--    Number-based reconciler both manufactures and misses. Only BigInt catches it.
UPDATE transactions SET value = value + 1
 WHERE hash = '0x4128f188bfb8136b6a12f8daf06cabf04b7667c030acbff4ea478738d62b510c';

COMMIT;

-- After seeding, both sides still report 8 transactions: the fabricated row exactly masks the
-- missing one. A count comparison passes while both sides of the set are wrong.
SELECT s.id AS seeded_sync,
       (SELECT COUNT(*) FROM sync_transactions WHERE "syncId" = s.id) AS linked_transactions
  FROM syncs s
 WHERE s.address = '0x613700baf1481f3781a6b3ec9e44a4585f89dfbc'
 ORDER BY s."balanceBlock" DESC, s."createdAt" DESC
 LIMIT 1;
