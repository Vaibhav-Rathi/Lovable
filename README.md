# Lovable Clone (learning project)

Chat with an AI that writes and runs a web app for you.

```
web (Next.js :3000) ──▶ api (Express :4000) ──▶ agent (LLM loop :5000) ──▶ sandbox (E2B + S3 :7000)
                              │
                        Postgres (Neon)
```

| Path | What it is |
| --- | --- |
| `apps/web` | Next.js + Tailwind UI. Talks only to `api`. |
| `apps/api` | Express + Prisma + Zod. The only service that touches the DB. |
| `apps/agent` | Custom agent loop on OpenRouter. Uses `sandbox` as its tools. |
| `apps/sandbox` | Wraps E2B (run code) and S3 (save code before the box dies). |
| `packages/db` | Prisma schema, migrations and the one shared `prisma` client. Only `api` depends on it. |
| `packages/shared` | Zod schemas, types and constants shared by every app. |
| `packages/typescript-config` | Shared tsconfigs (`base`, `nextjs`, `node`). |
| `packages/eslint-config` | Shared ESLint configs (`base`, `node`, `next-js`). |

## Getting started

```bash
pnpm install
docker compose up -d   # Redis (the agent's job queue)

# one .env per app (copy the examples, fill in keys as each phase needs them)
cp apps/web/.env.example     apps/web/.env.local
cp apps/api/.env.example     apps/api/.env
cp apps/agent/.env.example   apps/agent/.env
cp apps/sandbox/.env.example apps/sandbox/.env
cp packages/db/.env.example  packages/db/.env

pnpm dev            # starts all 4 apps
```

Check that each one is alive:
- http://localhost:3000 — the app (landing page)
- http://localhost:4000/health
- http://localhost:5000/health
- http://localhost:7000/health

## Commands

| Command | What it does |
| --- | --- |
| `pnpm dev` | Development: all 4 apps with auto-reload (start Redis first: `docker compose up -d`) |
| `pnpm build` | Build everything (only what changed) |
| `pnpm start` | Build, then run all 4 apps in production mode |
| `pnpm prod` | **One command from a fresh checkout:** start Redis, apply database migrations, build, run all 4 apps |
| `pnpm lint`, `pnpm check-types` | Checks |

For a real server, set `NODE_ENV=production` in `apps/api/.env` and run under a process manager (pm2 / systemd) so the apps restart after a crash or reboot.

## Database (Prisma + Neon)

Everything lives in `packages/db`:

```
packages/db/
  prisma/schema.prisma   <- edit models here
  prisma/migrations/     <- SQL history (commit these)
  prisma.config.ts       <- CLI config, reads DIRECT_URL from packages/db/.env
  src/index.ts           <- exports `prisma` (+ all generated types)
  src/generated/prisma   <- generated client (git-ignored)
```

Two Neon URLs:
- `packages/db/.env` → `DIRECT_URL` (host **without** `-pooler`) — used by migrations.
- `apps/api/.env` → `DATABASE_URL` (host **with** `-pooler`) — used by the running app.

```bash
pnpm db:migrate -- --name add_something   # after editing schema.prisma: create + apply a migration
pnpm db:generate                          # regenerate the client (also runs on `pnpm build`)
pnpm db:studio                            # browse the data in a GUI
```

In code: `import { prisma, type User } from "@repo/db";`
