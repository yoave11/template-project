# Ethereum Transactions Fetcher — Design

**Date:** 2026-08-25
**Status:** Implemented. See "Changes made during implementation" at the end for where the built
code departs from this design and why.

## Purpose

Collect Ethereum normal transactions for a given wallet address over a caller-supplied block
range, persist them alongside a balance snapshot, and expose the stored data over three HTTP
endpoints.

## Scope

In scope:

- `POST /start_sync` — fetch and persist transactions plus a balance snapshot for one address.
- `GET /transactions?address=` — read stored transactions plus the block ranges of that
  address's syncs.
- `GET /balance?address=` — read the most recent stored balance snapshot.

Out of scope:

- Internal transactions. The task specifies normal transactions only.
- ERC-20/721 token transfers.
- Chains other than Ethereum mainnet, though the client is parameterised by `chainId`.
- Background job processing. Syncs run inline in the request.

## Key findings that shaped this design

These were verified against the live Etherscan API on 2026-08-25, not assumed.

1. **Etherscan API V1 is dead.** `https://api.etherscan.io/api` returns
   `{"status":"0","message":"NOTOK","result":"You are using a deprecated V1 endpoint, switch to
   Etherscan API V2 using https://docs.etherscan.io/v2-migration"}`. All calls must use V2 at
   `https://api.etherscan.io/v2/api` with a `chainid` parameter (`1` for mainnet).

2. **An empty result is not an error.** A block range containing no transactions returns
   `{"status":"0","message":"No transactions found","result":[]}`. Treating every `status:"0"`
   as a failure would turn a normal empty sync into a 502.

3. **Etherscan does not validate address format.** `action=balance` for the malformed address
   `0xdeadbeef` returns `{"status":"1","message":"OK","result":"0"}`. A typo'd address silently
   produces a successful sync with a zero balance. We must validate the address ourselves with
   `^0x[a-fA-F0-9]{40}$` before making any call.

4. **Balance cannot be derived from transactions.** See "Why balance is stored" below.

5. **Balance is always read at chain head.** `action=balance` accepts only `tag=latest`; there
   is no arbitrary block parameter. See "Why balanceBlock exists" below.

## Why balance is stored, not computed

The alternative — deriving balance by summing transaction values and gas fees — was tested and
rejected.

For the example wallet `0x613700baf1481f3781a6b3ec9e44a4585f89dfbc`, summing all 8 transactions
from genesis reproduces the API balance exactly (`526758870078514` wei). That match is a
property of this particular wallet, not of the method. It fails in four ways:

**Partial block ranges have no opening balance.** `start_block` and `end_block` are caller
inputs, so a sync is a slice of history. Computing over a slice yields nonsense, including
negative balances:

| range | computed | correct |
| --- | --- | --- |
| `0` – `99999999` | `526758870078514` | yes |
| `15200000` – `99999999` | `-17934581129921486` | no |
| `16000000` – `99999999` | `-22626672463536482` | no |
| `0` – `16000000` | `23153431333614996` | no |

Recovering the opening balance would require an archive-node `eth_getBalance` at `start_block`,
which is a balance fetch by another name.

**Internal transactions are excluded by the task and carry most of the value.** ETH moved by
contracts — DEX payouts, staking withdrawals, multisig disbursements, `SELFDESTRUCT` refunds —
never appears in `txlist`. Sampling the first 100 internal rows for three well-known wallets:

| wallet | net ETH invisible to `txlist` |
| --- | --- |
| `0xd8da6bf26964af9d7eed9e03e53415d37aa96045` | 64,708 ETH |
| `0xab5801a7d398351b8be11c439e05c5b3259aec9b` | 244,517 ETH |
| `0x1db3439a222c519ab44bb1144fc28167b4fa6ee6` | 134,036 ETH |

The example wallet has zero internal transactions, which is precisely why its computation
matched.

**Beacon-chain withdrawals and block rewards are not transactions at all.** They appear in
neither `txlist` nor `txlistinternal`, so no amount of additional fetching closes the gap.

**`GET /balance` has nothing to read without the column.** The endpoint is defined as a pure
read of stored state.

## Why balanceBlock exists

`action=balance` supports only `tag=latest`, so the balance returned always reflects the current
chain head regardless of the `end_block` requested. Chain head at time of writing was
`25831026`.

A sync of blocks `0` – `16000000` therefore persists transactions from block 16,000,000 and a
balance from block 25,831,026 — roughly 9.8 million blocks apart — in a single row. Without an
explicit marker, a reader reasonably assumes `balanceWei` is the balance at `endBlock`. It is
not.

`balanceBlock` records the block the balance actually came from, fetched via
`module=proxy&action=eth_blockNumber` in the same `Promise.all` as the other calls, so it costs
no additional latency.

It also gives `GET /balance` a correct ordering key. "Most recent balance" ordered by
`createdAt` uses the server clock, which drifts and does not account for API lag; ordered by
`balanceBlock` it uses chain state.

## Architecture

Three layers, following the existing `items` vertical and CLAUDE.md §2 (apps contain wiring,
libraries contain logic).

```
apps/server          routes -> schemas (zod) -> services -> repositories
libs/database        Sequelize models, associations, repositories, migration
libs/ethereum        Etherscan V2 HTTP client, types, errors  (no DB dependency)
```

`libs/ethereum` has no knowledge of the database and no Sequelize import, so it is unit-testable
against a mocked `fetch` alone.

## Data model

Conventions match the existing schema: `freezeTableName`, `underscored: false`, quoted camelCase
columns, `TIMESTAMPTZ` timestamps, raw SQL in a `sequelize-cli` migration.

### `syncs`

One row per `POST /start_sync` call.

| column | type | notes |
| --- | --- | --- |
| `id` | `SERIAL PRIMARY KEY` | |
| `address` | `VARCHAR(42) NOT NULL` | lowercased on write, indexed |
| `startBlock` | `BIGINT NOT NULL` | as requested |
| `endBlock` | `BIGINT NOT NULL` | as requested |
| `balanceWei` | `NUMERIC(78,0) NOT NULL` | balance at `balanceBlock`, not at `endBlock` |
| `balanceBlock` | `BIGINT NOT NULL` | chain head when the sync ran |
| `createdAt` | `TIMESTAMPTZ NOT NULL` | |
| `updatedAt` | `TIMESTAMPTZ NOT NULL` | |

Index: `idx_syncs_address` on `(address)`.

No `status` column. Syncs are wrapped in a database transaction and roll back on failure, so a
persisted sync is by definition a complete one.

No `transactionCount` column. It is exactly derivable as
`SELECT COUNT(*) FROM sync_transactions WHERE "syncId" = $1`, an index-only scan on the
composite primary key, and a denormalised counter would drift when cascade deletes fire.

### `transactions`

One row per on-chain transaction, shared across every sync and wallet that observed it.

| column | type | notes |
| --- | --- | --- |
| `id` | `SERIAL PRIMARY KEY` | |
| `hash` | `VARCHAR(66) NOT NULL UNIQUE` | conflict target for upsert |
| `blockNumber` | `BIGINT NOT NULL` | indexed |
| `timestamp` | `TIMESTAMPTZ NOT NULL` | converted from Etherscan's unix `timeStamp` string |
| `fromAddress` | `VARCHAR(42) NOT NULL` | indexed |
| `toAddress` | `VARCHAR(42)` | nullable — contract-creation transactions have an empty `to` |
| `value` | `NUMERIC(78,0) NOT NULL` | wei |
| `gas` | `NUMERIC(78,0)` | |
| `gasPrice` | `NUMERIC(78,0)` | |
| `gasUsed` | `NUMERIC(78,0)` | |
| `nonce` | `BIGINT` | |
| `transactionIndex` | `INTEGER` | |
| `isError` | `BOOLEAN NOT NULL DEFAULT false` | from Etherscan's `isError` string |
| `contractAddress` | `VARCHAR(42)` | |
| `methodId` | `VARCHAR(10)` | |
| `functionName` | `TEXT` | |
| `createdAt` | `TIMESTAMPTZ NOT NULL` | |
| `updatedAt` | `TIMESTAMPTZ NOT NULL` | |

Indexes: unique on `(hash)`; `idx_transactions_from` on `(fromAddress)`;
`idx_transactions_to` on `(toAddress)`; `idx_transactions_block` on `(blockNumber)`.

`from` and `to` are SQL reserved words, hence `fromAddress` and `toAddress`. They are serialised
back to `from` and `to` in JSON responses.

All wei-scale values use `NUMERIC(78,0)`, which covers `uint256` maximum (~1.15 × 10^77).
Sequelize `DECIMAL` returns these as JavaScript strings from the `pg` driver, so they never pass
through `Number` and never lose precision. `BIGINT` columns are likewise returned as strings and
serialised as strings, matching Etherscan's own convention of stringifying every numeric.

### `sync_transactions`

Join table. A transaction observed by several overlapping syncs is stored once and linked many
times.

| column | type | notes |
| --- | --- | --- |
| `syncId` | `INTEGER NOT NULL` | `REFERENCES syncs(id) ON DELETE CASCADE` |
| `transactionId` | `INTEGER NOT NULL` | `REFERENCES transactions(id) ON DELETE CASCADE` |

Primary key: `(syncId, transactionId)`. No timestamps.

Sequelize associations live in `libs/database/src/lib/models/associations.ts`, invoked from the
library entry point:

```ts
SyncModel.belongsToMany(TransactionModel, {
  through: SyncTransactionModel, foreignKey: 'syncId', otherKey: 'transactionId', as: 'transactions',
});
TransactionModel.belongsToMany(SyncModel, {
  through: SyncTransactionModel, foreignKey: 'transactionId', otherKey: 'syncId', as: 'syncs',
});
```

### No `wallets` table

`address` on `syncs` answers both read endpoints. A wallets table would add a join without
adding an answer.

## Etherscan client

`libs/ethereum/src/lib/etherscanClient.ts` exports an `EtherscanClient` class. Configuration is
injected through the constructor (`{ apiKey, baseUrl, chainId, timeoutMs }`) per CLAUDE.md §5;
a module-level `createEtherscanClient()` factory reads environment variables. The class is
exported without a singleton instance, and uses regular method syntax rather than arrow
properties.

Node 20.19.5 provides a global `fetch`, so no HTTP dependency is added.

### Methods

- `fetchNormalTransactions(address, startBlock, endBlock): Promise<EtherscanTransaction[]>`
- `fetchBalance(address): Promise<string>` — wei as a string
- `fetchBlockNumber(): Promise<number>` — `module=proxy&action=eth_blockNumber`, hex-decoded

### Pagination

Etherscan caps a single query at 10,000 results and its page-offset pagination is unreliable
beyond that. The client requests `offset=10000` and, when a page returns a full 10,000 rows,
advances `startblock` to the last observed `blockNumber` and repeats, rather than incrementing
`page`. Because a block boundary can be split across two requests, the same hash may be returned
twice; this is resolved by hash deduplication before persistence.

Requests are spaced 200 ms apart to stay inside the free tier's 5 requests/second limit.

### Error handling

- `status:"0"` with `message:"No transactions found"` returns `[]`.
- Any other `status:"0"` raises `EtherscanError` carrying `status` and `apiMessage`.
- Network failures and 5xx responses are retried up to 3 times with exponential backoff.
- Requests carry an `AbortSignal` timeout.

## Sync flow

`POST /start_sync` runs synchronously and returns only when persistence has committed.

1. Validate the body with zod. Reject a malformed address, a negative or non-integer block, or
   `end_block < start_block` with 400.
2. Lowercase the address.
3. `Promise.all([fetchBalance, fetchBlockNumber, fetchNormalTransactions])`.
4. Deduplicate the fetched transactions by hash in memory.
5. Open a Sequelize transaction:
   - insert the `syncs` row;
   - `TransactionModel.bulkCreate(rows, { updateOnDuplicate: [...], conflictAttributes: ['hash'], returning: true, transaction })`;
   - `SyncTransactionModel.bulkCreate(links, { ignoreDuplicates: true, transaction })`.
6. Commit.

Step 4 is mandatory, not an optimisation. PostgreSQL rejects an `ON CONFLICT DO UPDATE` that
affects the same row twice within one statement, so a duplicate hash from pagination overlap
would abort the whole insert.

The conflict target is `hash`, a unique constraint rather than the primary key, so Sequelize
must be told about it explicitly instead of inferring it. The project resolves Sequelize to
6.37.8, but `node_modules` was absent while this design was written, so the exact option name
(`conflictAttributes`) could not be verified against the installed typings. The first
implementation step is to confirm it against Sequelize 6.37.8. If it is unavailable or behaves
differently, the fallback is a raw `INSERT ... ON CONFLICT ("hash") DO UPDATE ... RETURNING id`
through `sequelize.query`, which is equivalent and keeps the single-statement upsert.

A failure anywhere rolls the transaction back, so there are no partially written syncs and no
sync row without its links.

## HTTP API

### `POST /start_sync`

Request:

```json
{ "address": "0x613700baf1481f3781a6b3ec9e44a4585f89dfbc", "start_block": "0", "end_block": "99999999" }
```

Blocks arrive as strings in the task specification and are coerced with
`z.coerce.number().int().nonnegative()`, with a refinement asserting `end_block >= start_block`.

Response `200`:

```json
{ "message": "Sync completed for wallet 0x613700baf1481f3781a6b3ec9e44a4585f89dfbc" }
```

### `GET /transactions?address=`

Response `200`:

```json
{
  "transactions": [
    {
      "hash": "0x4128f1...",
      "timestamp": "2022-07-14T12:13:36.000Z",
      "from": "0x3cd751e6b0078be393132286c442345e5dc49699",
      "to": "0x613700baf1481f3781a6b3ec9e44a4585f89dfbc",
      "value": "18461340000000000",
      "block_number": "15140682",
      "gas_used": "21000",
      "gas_price": "20804205497",
      "is_error": false,
      "function_name": ""
    }
  ],
  "block_ranges": [
    { "sync_id": 1, "start_block": "0", "end_block": "99999999", "synced_at": "2026-08-25T10:00:00.000Z" }
  ]
}
```

Transactions are selected with `WHERE "fromAddress" = $1 OR "toAddress" = $1`, ordered by
`timestamp DESC`. This is the literal reading of the requirement, "all transactions stored in the
database for the given address".

It has one asymmetry worth stating explicitly. If wallet B is synced and a transaction ran from B
to X, that transaction is returned for address X even though X has never been synced, so
`transactions` can be non-empty while `block_ranges` is empty. The alternative — joining through
`sync_transactions` to `syncs.address` — would guarantee that every returned transaction belongs
to a listed range, but would hide data we hold. The literal reading was chosen.

Optional `limit` and `offset` query parameters are supported. The default is unbounded, matching
the specification's "all transactions".

`block_ranges` is drawn from `syncs WHERE address = $1 ORDER BY "createdAt" ASC`.

Responses use `snake_case`, consistent with the `start_block` / `end_block` request body.

### `GET /balance?address=`

Reads the most recent stored snapshot — `syncs WHERE address = $1 ORDER BY "balanceBlock" DESC
LIMIT 1`. No Etherscan call.

Response `200`:

```json
{
  "address": "0x613700baf1481f3781a6b3ec9e44a4585f89dfbc",
  "balance_wei": "526758870078514",
  "balance_block": "25831026",
  "sync_id": 3,
  "synced_at": "2026-08-25T10:00:00.000Z"
}
```

Response `404` when the address has never been synced.

## Error handling

Errors propagate to a central `errorHandler` middleware (CLAUDE.md §6) rather than being caught
per route. Custom classes: `EtherscanError` in `libs/ethereum`, `BadRequestError` and
`NotFoundError` in `apps/server/src/errors/httpErrors.ts`.

| condition | status |
| --- | --- |
| zod validation failure, malformed address, inverted block range | `400` |
| `GET /balance` for a never-synced address | `404` |
| `EtherscanError`, upstream timeout or exhausted retries | `502` |
| anything else | `500` |

`502` rather than `500` for upstream failures, because the fault is Etherscan's, and the
distinction matters to a caller deciding whether to retry.

The existing `apps/server/src/routes/items.ts` keeps its per-route `try`/`catch`. Migrating it is
unrelated to this work.

## Testing

Two suites, mirroring the split in the existing codebase.

**`libs/ethereum` unit tests** mock `global.fetch`, with no database:

- a successful `txlist` parse into typed transactions;
- `{"status":"0","message":"No transactions found"}` resolving to `[]`;
- multi-page pagination advancing `startblock` and deduplicating the boundary hash;
- a non-empty-result API error raising `EtherscanError`;
- retry then success after a transient 5xx;
- balance and block-number parsing, including hex decoding.

**`apps/server` integration tests** use `supertest` against a real PostgreSQL instance with
`sequelize.sync({ force: true })`, matching `items.integration.test.ts`, and mock
`EtherscanClient`:

- a full sync persisting `syncs`, `transactions` and `sync_transactions` rows;
- re-syncing an overlapping range adding a second `syncs` row and new links without duplicating
  any `transactions` row;
- `GET /transactions` returning both inbound and outbound transactions plus every block range;
- `GET /transactions` for an unknown address returning empty arrays;
- `GET /balance` returning the newest snapshot by `balanceBlock`;
- `GET /balance` returning `404` for an unsynced address;
- `400` for a malformed address, a negative block, and `end_block < start_block`;
- `502` when the client raises `EtherscanError`;
- wei-scale values surviving as exact strings.

A new `libs/ethereum/jest.config.ts` mirrors `libs/database/jest.config.ts`, and the root `test`
script becomes `jest --projects apps/server libs/database libs/ethereum --runInBand`.

## Configuration

Added to `.env.example` with a blank key:

```
ETHERSCAN_API_KEY=
ETHERSCAN_BASE_URL=https://api.etherscan.io/v2/api
ETHERSCAN_CHAIN_ID=1
ETHERSCAN_TIMEOUT_MS=15000
```

The real key belongs in `.env`, which is already gitignored, and is never committed. The key
supplied for this task was transmitted in plaintext chat and should be rotated at etherscan.io
once the exercise is complete. `createEtherscanClient()` throws at startup if
`ETHERSCAN_API_KEY` is absent, rather than failing on the first request.

## Files

**New — `libs/ethereum`** (generated with
`nx g @nx/node:library --name=libs/ethereum --importPath=@bismarck/ethereum --buildable=false`):

- `src/index.ts`
- `src/lib/etherscanClient.ts`
- `src/lib/etherscanConfig.ts`
- `src/lib/types.ts`
- `src/lib/errors.ts`
- `src/__tests__/etherscanClient.test.ts`
- `jest.config.ts`
- `README.md`

**`libs/database`:**

- `src/lib/models/SyncModel.ts` (new)
- `src/lib/models/TransactionModel.ts` (new)
- `src/lib/models/SyncTransactionModel.ts` (new)
- `src/lib/models/associations.ts` (new)
- `src/lib/models/index.ts` (edit)
- `src/lib/repositories/SyncRepository.ts` (new)
- `src/lib/repositories/TransactionRepository.ts` (new)
- `src/lib/repositories/index.ts` (edit)
- `src/lib/types/index.ts` (edit)
- `src/index.ts` (edit — invoke associations)
- `migrations/20260825000001-create-ethereum-tables.js` (new)

**`apps/server`:**

- `src/schemas/syncSchemas.ts` (new)
- `src/services/syncService.ts` (new)
- `src/services/walletService.ts` (new)
- `src/routes/ethereum.ts` (new)
- `src/errors/httpErrors.ts` (new)
- `src/middleware/errorHandler.ts` (new)
- `src/middleware/validate.ts` (edit — add `validateQuery`, since the existing `validate` reads
  only `req.body`)
- `src/server.ts` (edit — mount routes and the error handler)
- `src/__tests__/ethereum.integration.test.ts` (new)

**Root:**

- `.env.example` (edit)
- `package.json` (edit — `test` script)
- `tsconfig.base.json` (edit — `@bismarck/ethereum` path, added by the generator)
- `README.md` (edit — document the endpoints)

## Known limitations

- `GET /transactions` is unbounded by default. A wallet with a very large history returns a very
  large payload unless `limit` is passed.
- A sync of a wide block range on a busy wallet holds the HTTP request open for the duration of
  pagination. Moving to a queue is the natural next step if that becomes a problem; the response
  contract would change from `{ message }` to a job identifier.
- Balance reflects chain head, never `endBlock`, because the upstream API offers no alternative.
  `balanceBlock` records this rather than hiding it.
- Chain reorganisations are not handled. A transaction orphaned after being stored remains
  stored.

## Changes made during implementation

**The free tier limit is 3 requests per second, not 5, and rate limiting is invisible to an HTTP
status check.** Etherscan answers a throttled request with HTTP 200 and
`{"status":"0","result":"Max calls per sec rate limit reached (3/sec)"}`. The retry logic
designed above only covered network errors and HTTP 429/5xx, so a transient throttle became a
hard 502. Observed live: four `POST /start_sync` calls in quick succession, and the later ones
failed. The client now matches the rate-limit message, retries it with its own delay, and raises
`EtherscanError` only once attempts are exhausted. `MAX_ATTEMPTS` went from 3 to 4 and the
pagination spacing from 200 ms to 350 ms.

**The sync makes two concurrent calls rather than three.** `Promise.all` over balance, block
number and transactions put exactly three requests in flight against a three-per-second limit.
Balance and block number now run together and the paginating call follows. The retry above still
covers the case; this just stops provoking it.

**Client delays are injectable.** `pageDelayMs`, `retryBaseDelayMs` and `rateLimitDelayMs` are
optional `EtherscanClientConfig` fields. Production uses the defaults; tests pass zero, so the
retry paths are exercised without the suite waiting on real delays.

**No `validateQuery` middleware.** Schemas are parsed inside the route handlers instead, for
both body and query, and the central error handler translates `ZodError` into the same
`{ error: 'Validation failed', details: [...] }` shape the existing `/items` routes produce.
The middleware would have had to smuggle its result through `res.locals` and be cast back,
losing type safety for no gain.

**`conflictAttributes` was confirmed.** It is present in Sequelize 6.37.8 `BulkCreateOptions`, so
the raw-SQL fallback described above was not needed.

**Two pre-existing bugs were fixed, both in the path of this work.**

`apps/server/src/index.ts` called `dotenv.config()` as a statement after its imports. Imports are
evaluated first, so `@bismarck/database` built its Sequelize instance from an empty environment
and the server connected to the default host and port rather than the configured one — it could
not start at all against the project's own Docker Postgres on port 5433. Environment loading
moved into `apps/server/src/loadEnv.ts`, imported for its side effect before anything else, since
import order *is* preserved.

`ItemRepository.findAll` ordered only by `createdAt`, which has millisecond resolution. Two rows
created in the same millisecond tie, and `items.integration.test.ts` failed roughly one run in
three. Ordering now falls through to `id`. `TransactionRepository.findByAddress` got the same
treatment, falling through block number, position within the block, and `id`, so `limit`/`offset`
paging is stable.

**`transactionCount` stayed out, and so did an unused `countBySync` repository method** that was
written and then removed for the same reason.

## Verification

- 70 tests pass across `apps/server`, `libs/database` and `libs/ethereum`; the previously flaky
  items test was run five times consecutively without failure.
- The migration was applied and rolled back against a scratch database, and the resulting schema
  inspected column by column.
- All three endpoints were exercised end to end against the live Etherscan API with the example
  wallet: 8 transactions stored, balance `526758870078514` wei matching the API exactly, and
  `balance_block` visibly ahead of `end_block` as the design predicts.
- Re-syncing an overlapping range left 8 transaction rows and 8 distinct hashes while adding a
  second sync and a second set of links, confirming the upsert and the many-to-many relation.
- Error paths confirmed live: 400 for a malformed address, a negative block and an inverted
  range; 404 for an unsynced balance; 200 with no error for an empty block range.
