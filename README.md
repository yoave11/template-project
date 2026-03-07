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
│   └── database/        # Sequelize models, repositories, migrations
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

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/health` | Health check |
| GET | `/items` | List all items |
| GET | `/items/:id` | Get item by ID |
| POST | `/items` | Create item (Zod validated) |

### POST /items Body

```json
{
  "name": "My Item",
  "description": "Optional description"
}
```

## Docker Build

```bash
# Build server image
docker build --build-arg SERVICE_NAME=server -t bismarck-server .
```

## Environment Variables

Copy `.env.example` to `.env` and adjust as needed. See the file for all available variables.
