# NX Template Monorepo Design

## Overview
Minimal NX monorepo template based on ~/repos/apartment-finder patterns. Provides a reusable starting point for building apps with a REST API, Next.js frontend, and shared database library.

## Structure
```
bismarck/
├── apps/
│   ├── server/          # Express REST API (port 5000)
│   └── web/             # Next.js app (port 6001)
├── libs/
│   └── database/        # Sequelize + migrations + demo table
├── docker-compose.yml   # Postgres 15 + Redis 7
├── Dockerfile           # Multi-stage build
├── nx.json
├── tsconfig.base.json
├── package.json
├── .env.example
└── README.md
```

## Stack
- **Runtime**: Node 20, TypeScript 5.x
- **Package manager**: pnpm
- **Monorepo**: NX
- **Server**: Express + Zod validation
- **Frontend**: Next.js + Tailwind CSS
- **Database**: Sequelize + PostgreSQL
- **Cache**: Redis (via ioredis)
- **Build**: esbuild (server), Next.js built-in (web)

## Key Decisions
- Manual setup (no NX generators) for full control
- npm scope: @bismarck
- Repository pattern for DB access
- Demo table: `items` (id, name, description, createdAt, updatedAt)
- Demo endpoints: GET /items, POST /items, GET /items/:id
- Zod middleware validates POST body
- Multi-stage Dockerfile with SERVICE_NAME build arg
