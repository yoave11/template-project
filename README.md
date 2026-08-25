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

## Running in Development

### Prerequisites

Node 20 and pnpm 10. Docker must be running for PostgreSQL and Redis.

### First-time setup

```bash
# 1. Install dependencies
pnpm install

# 2. Create your local env file
cp .env.example .env

# 3. Add your Etherscan API key to .env (required for the sync endpoints)
#    Get one free at https://etherscan.io/myapikey
#    ETHERSCAN_API_KEY=your_key_here

# 4. Start PostgreSQL (port 5433) and Redis (port 6380)
pnpm docker:up

# 5. Create the tables
pnpm migrate
```

`.env` is gitignored. Never commit real keys — `.env.example` holds blank placeholders only.

The Docker ports are deliberately non-standard (5433 and 6380) so they don't collide with a
PostgreSQL or Redis you may already be running locally.

### Day-to-day

```bash
pnpm dev:server    # Express API on http://localhost:5000, hot reloads on save
pnpm dev:web       # Next.js on http://localhost:6001
```

`dev:server` runs the TypeScript sources directly through `ts-node-dev`, so a save restarts the
process in about a second. No build step needed.

Verify it came up:

```bash
curl -s http://localhost:5000/health
# {"status":"OK","timestamp":"..."}
```

### Testing the Ethereum endpoints

```bash
# Sync a wallet
curl -s -X POST http://localhost:5000/start_sync \
  -H 'Content-Type: application/json' \
  -d '{"address":"0x613700baf1481f3781a6b3ec9e44a4585f89dfbc","start_block":"0","end_block":"99999999"}'

# Read what was stored
curl -s "http://localhost:5000/transactions?address=0x613700baf1481f3781a6b3ec9e44a4585f89dfbc"
curl -s "http://localhost:5000/balance?address=0x613700baf1481f3781a6b3ec9e44a4585f89dfbc"
```

### Tests

```bash
pnpm test
```

**`pnpm test` drops every table in the `bismarck` database.** The integration suites run
`sequelize.sync({ force: true })` against the same database development uses, so any data you
synced is lost. Re-run `pnpm migrate` afterwards.

### Inspecting the database

```bash
docker exec -it bismarck-postgres psql -U postgres -d bismarck

# Or a one-off query
docker exec bismarck-postgres psql -U postgres -d bismarck -c "SELECT * FROM syncs;"
```

Clear synced data without touching the schema:

```bash
docker exec bismarck-postgres psql -U postgres -d bismarck \
  -c "TRUNCATE sync_transactions, transactions, syncs RESTART IDENTITY CASCADE;"
```

### Running the production build locally

```bash
pnpm build:server
node dist/apps/server/index.js
```

### Troubleshooting

| Symptom | Cause and fix |
|---------|---------------|
| `database "bismarck" does not exist` | Postgres isn't up, or migrations never ran. `pnpm docker:up && pnpm migrate` |
| `ETHERSCAN_API_KEY is not set` | Missing key in `.env`. Only the sync endpoints need it; `/health` and `/items` work without one |
| `502 Upstream Etherscan request failed` | Bad or rate-limited key. The free tier allows 3 requests/second; the client retries, but sustained hammering still exhausts it |
| `EADDRINUSE` on 5000 | Something else holds the port. `pkill -f "apps/server/src/index.ts"` or change `PORT` in `.env` |
| `DROP DATABASE ... being accessed by other users` | Stop the dev server first; Sequelize keeps a connection pool open |
| Migrations report "already up to date" but tables are missing | You're pointed at a different database. Check `DB_NAME` and `DATABASE_URL` in `.env` |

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
