# Bismarck

NX monorepo template with Express REST API, Next.js frontend, and shared database library.

## Stack

- **Monorepo**: NX
- **Server**: Express + Zod validation
- **Web**: Next.js + Tailwind CSS
- **Database**: PostgreSQL + Sequelize
- **Cache**: Redis
- **Runtime**: Node 20, TypeScript

## Quick Start

```bash
# Install dependencies
pnpm install

# Start databases
pnpm docker:up

# Run migrations
pnpm migrate

# Start development servers
pnpm dev:server   # http://localhost:5000
pnpm dev:web      # http://localhost:6001
```

## Project Structure

```
bismarck/
├── apps/
│   ├── server/          # Express REST API (port 5000)
│   └── web/             # Next.js app (port 6001)
├── libs/
│   ├── database/        # Sequelize models, repositories, migrations
│   ├── ethereum/        # Etherscan V2 API client
│   └── redis/           # Redis connection
├── docker-compose.yml   # PostgreSQL + Redis
├── Dockerfile           # Multi-stage production build
└── nx.json              # NX workspace config
```

## Scripts

| Command | Description |
|---------|-------------|
| `pnpm dev:server` | Start Express server in dev mode |
| `pnpm dev:web` | Start Next.js in dev mode |
| `pnpm build` | Build all apps |
| `pnpm docker:up` | Start PostgreSQL and Redis |
| `pnpm docker:down` | Stop containers |
| `pnpm migrate` | Run database migrations |
| `pnpm migrate:undo` | Rollback last migration |
| `pnpm migrate:create <name>` | Create new migration |
| `pnpm test` | Run all test suites |

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/health` | Health check |
| GET | `/items` | List all items |
| GET | `/items/:id` | Get item by ID |
| POST | `/items` | Create item (Zod validated) |
| POST | `/start_sync` | Fetch and store a wallet's transactions and balance |
| GET | `/transactions?address=` | Stored transactions plus the block ranges of every sync |
| GET | `/balance?address=` | Latest stored balance snapshot |

### POST /items Body

```json
{
  "name": "My Item",
  "description": "Optional description"
}
```

## Ethereum transaction sync

Collects normal (non-internal) transactions for a wallet over a block range, together with a
balance snapshot. Backed by three tables: `syncs`, `transactions`, and a `sync_transactions` join
table, so overlapping syncs share transaction rows instead of duplicating them.

Requires `ETHERSCAN_API_KEY` in `.env`. Get one at
[etherscan.io/myapikey](https://etherscan.io/myapikey).

### POST /start_sync

```bash
curl -X POST http://localhost:5000/start_sync \
  -H 'Content-Type: application/json' \
  -d '{
    "address": "0x613700baf1481f3781a6b3ec9e44a4585f89dfbc",
    "start_block": "0",
    "end_block": "99999999"
  }'
```

```json
{ "message": "Sync completed for wallet 0x613700baf1481f3781a6b3ec9e44a4585f89dfbc" }
```

Runs synchronously and returns once the write has committed. The whole sync is one database
transaction, so a failure leaves nothing behind. Re-running an overlapping range adds a new sync
and new links without duplicating transaction rows.

### GET /transactions

```bash
curl "http://localhost:5000/transactions?address=0x613700baf1481f3781a6b3ec9e44a4585f89dfbc"
```

```json
{
  "transactions": [
    {
      "hash": "0xf6c53ed8...",
      "timestamp": "2023-01-24T19:14:59.000Z",
      "from": "0x613700baf1481f3781a6b3ec9e44a4585f89dfbc",
      "to": "0x4dbd4fc535ac27206064b68ffcf827b0a60bab3f",
      "value": "17691811116336404",
      "block_number": "16478692"
    }
  ],
  "block_ranges": [
    { "sync_id": 1, "start_block": "0", "end_block": "99999999", "synced_at": "2026-08-25T08:52:46.552Z" }
  ]
}
```

Matches the address on either side of the transfer. Optional `limit` and `offset` query
parameters; unbounded by default.

### GET /balance

```bash
curl "http://localhost:5000/balance?address=0x613700baf1481f3781a6b3ec9e44a4585f89dfbc"
```

```json
{
  "address": "0x613700baf1481f3781a6b3ec9e44a4585f89dfbc",
  "balance_wei": "526758870078514",
  "balance_block": "25831137",
  "sync_id": 1,
  "synced_at": "2026-08-25T08:52:46.552Z"
}
```

Reads stored state only, and returns 404 for a wallet that has never been synced.

`balance_block` is not `end_block`. Etherscan's balance endpoint accepts only `tag=latest`, so a
balance always reflects chain head at the moment of the sync; this field records which block that
was. Balance is stored rather than derived because it cannot be computed from normal
transactions — internal transfers, beacon-chain withdrawals and block rewards never appear in
`txlist`, and a partial block range has no opening balance.

### Status codes

| Code | Meaning |
|------|---------|
| 400 | Malformed address, negative block, or `end_block` below `start_block` |
| 404 | `GET /balance` for a wallet that was never synced |
| 502 | Etherscan failed, timed out, or stayed rate limited across retries |

All wei and block values are strings end to end. `NUMERIC(78,0)` covers uint256, which would lose
precision the moment it passed through a JavaScript number.

## Docker Build

```bash
# Build server image
docker build --build-arg SERVICE_NAME=server -t bismarck-server .
```

## Environment Variables

Copy `.env.example` to `.env` and adjust as needed. See the file for all available variables.
