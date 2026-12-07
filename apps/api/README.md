# api

The main backend. The **only** service that touches the database. It never runs the
agent itself: it puts jobs on the Redis queue and agent pods pick them up.

```
src/
  index.ts           express app: cors (with cookies), routes, errors, startup checks
  routes/auth.ts     sign up (email -> code -> name+password), log in/out, me
  routes/projects.ts projects, chat, heartbeat, read-only code view
  routes/internal.ts agent -> api progress events (x-internal-secret)
  queue-events.ts    marks runs that died silently (crashed pod) as ERROR
  lib/               auth (bcrypt + JWT cookies), otp, mailer (Nodemailer), queue,
                     sandbox (client), runs (start a run + 20/day limit), dto
  middleware/        requireAuth, requireInternal, errorHandler
```

## Routes

| Method | Route | Auth | |
| --- | --- | --- | --- |
| POST | `/auth/signup/start` | – | `{email}` → emails a REGISTER code (10 min; resend after 60 s; 10/hour per IP) |
| POST | `/auth/signup/verify` | – | `{email, code}` → 15-min "verified" cookie (5 wrong tries max) |
| POST | `/auth/signup/complete` | verified cookie | `{name, password}` → creates user **and logs in** |
| POST | `/auth/password/forgot` | – | `{email}` → emails a RESET code if the account exists (same answer either way) |
| POST | `/auth/password/verify` | – | `{email, code}` → 15-min "verified" cookie |
| POST | `/auth/password/reset` | verified cookie | `{password}` → saved, **other devices logged out**, this one logged in |
| POST | `/auth/login` | – | `{email, password}` (30 tries/15 min per IP, 10 wrong passwords/15 min per account) |
| POST | `/auth/logout` | – | |
| GET | `/auth/me` | – | `{ user }`, or `{ user: null }` when logged out (200 either way) |
| GET / POST | `/projects` | session | list / `{prompt}` create + first run |
| GET / PATCH | `/projects/:id` | session | |
| DELETE | `/projects/:id` | session | sandbox + S3 copy + DB rows (409 while running) |
| GET | `/projects/:id/messages?after=<id>` | session | chat history |
| POST | `/projects/:id/messages` | session | `{content}` follow-up run (409 if running, 429 over 20/day) |
| GET | `/projects/:id/stream` | session | **live** (SSE): new messages, each file the agent writes, status |
| POST | `/projects/:id/stop` | session | Stop button (agent stops within ~1.5 s, keeps work so far) |
| POST | `/projects/:id/heartbeat` | session | every 60 s from the editor: keep/start the preview |
| GET | `/projects/:id/code` | session | files the agent wrote (database + current run from Redis) |
| GET | `/projects/:id/files`, `/file?path=` | session | everything in the live sandbox |
| POST | `/internal/projects/:id/events` | internal secret | agent progress |

### Where the code lives during a run

```
agent writes a file ─▶ api: Redis hash agent:files:<id>   ─▶ PUBLISH project:<id> ─▶ every api copy ─▶ browsers (SSE)
run ends (done / stopped / error / crashed) ─▶ all buffered files -> ProjectFile table in one transaction
```

Redis (not a variable in api) so it works with several api copies and survives an api restart.

## Run

```bash
cp .env.example .env   # database, JWT secret, SMTP, Redis, sandbox url, internal secret
pnpm dev               # http://localhost:4000/health
```
