# sandbox

Runs the user's app inside an isolated **E2B** VM and saves its code to **S3**.
It is the only service that talks to E2B or S3. Callers (agent, api) only ever say *"project X"*.

```
src/
  index.ts            express server, auth (x-internal-secret), errors, boot recovery, shutdown save
  routes.ts           HTTP routes (zod-validated)
  sandbox-manager.ts  one live sandbox per project: create / reuse / timers / retire
  snapshot.ts         tar the app -> S3, and S3 -> app (skipped until AWS keys are set)
  env.ts, constants.ts
template/
  template.ts         E2B template: Node 24 + the starter app + `npm run dev` on boot
  build.ts            builds it on E2B:  pnpm --filter sandbox template:build
  app/                the starter Vite + React + Tailwind app every project begins with
```

## Routes (all need the `x-internal-secret` header)

| Method | Route | What it does |
| --- | --- | --- |
| POST | `/projects/:projectId/sandbox` | Start or reuse the sandbox → `{sandboxId, previewUrl}` |
| DELETE | `/projects/:projectId/sandbox` | Save to S3, then kill |
| DELETE | `/projects/:projectId` | Project deleted: kill **without** saving + delete its S3 copy |
| POST | `/projects/:projectId/snapshot` | Save to S3 now, keep running |
| GET | `/projects/:projectId/files` | List files (no node_modules) |
| GET | `/projects/:projectId/file?path=src/App.tsx` | Read a file |
| PUT | `/projects/:projectId/file` | `{path, content}` write a file (preview hot-reloads) |
| DELETE | `/projects/:projectId/file?path=...` | Delete a file |
| POST | `/projects/:projectId/exec` | `{cmd, timeoutMs?}` → `{exitCode, stdout, stderr}` |

Every route **auto-starts** the sandbox if it isn't running (restoring the code from S3).

## When does the code get saved to S3?

This service runs 24/7, independent of whether the user's browser is open.

| Moment | Who triggers it |
| --- | --- |
| After every agent run | agent/api calls `POST /snapshot` (Phase 4) |
| No requests for 10 min (`SANDBOX_IDLE_MS`) | idle timer in this service → save + kill |
| Sandbox 55 min old (`SANDBOX_MAX_LIFETIME_MS`, Hobby max is 60) | same timer → save + kill; next request starts a fresh one |
| This service shuts down (deploy, Ctrl+C) | SIGTERM handler saves all; sandboxes keep running and are re-attached on boot |
| This service *crashes* | E2B kills the sandbox 5 min after our timer would have; work since the last save is lost |

AWS keys never go inside the sandbox: it runs LLM-written code.

## Try it

```bash
cp .env.example .env              # E2B_API_KEY + INTERNAL_SECRET
pnpm template:build               # once, or whenever template/ changes
pnpm dev

curl -X POST -H "x-internal-secret: $SECRET" localhost:7000/projects/demo/sandbox
# open the previewUrl in your browser
```
