# agent

The AI that builds apps. A **queue worker**: it has no public API. It takes jobs from
Redis, runs an LLM loop (OpenRouter) whose tools are the sandbox service's routes,
and reports progress to `api`. Runs as pods in Kubernetes; scale = more pods.

```
api ──add job──▶ Redis "agent-runs" ◀──take job── agent pod(s) ──▶ OpenRouter (LLM)
 ▲                                                     │──────────▶ sandbox service (E2B)
 └──── POST /internal/projects/:id/events ◀────────────┘
```

```
src/
  index.ts        starts the worker + /health (for Kubernetes); finishes running jobs on SIGTERM
  worker.ts       BullMQ worker: one job = one runAgent() call
  loop.ts         THE AGENT LOOP: ask LLM -> run tools -> repeat -> save to S3 -> done
  llm.ts          one fetch to OpenRouter /chat/completions (with prompt caching)
  tools.ts        list_files, read_file, write_file, delete_file, run_command
  prompt.ts       system prompt
  clients/        sandbox.ts (tools), api.ts (progress reports)
scripts/enqueue.ts  add a job by hand, without the api
Dockerfile          build from the repo root
k8s/                Kubernetes manifests (Redis + agent)
```

## Run locally

```bash
docker compose up -d                     # Redis (from the repo root)
pnpm --filter sandbox dev                # the agent's tools
pnpm --filter agent dev                  # the worker
pnpm --filter agent enqueue my-project "Build a todo app with dark mode"
```

## Run in Kubernetes

```bash
# 1. image (from the repo root)
docker build -f apps/agent/Dockerfile -t lovable-agent:dev .

# 2. secret, from your .env (never commit it)
kubectl create namespace lovable
kubectl -n lovable create secret generic agent-secrets \
  --from-env-file=<(grep -E '^(OPENROUTER_API_KEY|INTERNAL_SECRET)=' apps/agent/.env)

# 3. everything else
kubectl apply -k apps/agent/k8s
kubectl -n lovable get pods
kubectl -n lovable logs -f deployment/agent

# 4. scale
kubectl -n lovable scale deployment agent --replicas=4
```

`k8s/agent-config.yaml` decides where the pods find `api` and `sandbox`
(your laptop via `host.docker.internal`, or in-cluster services on DigitalOcean).

## Job lifecycle

| Situation | What happens |
| --- | --- |
| Normal run | sandbox up → LLM/tool loop (max `MAX_STEPS`) → save to S3 → `done` event |
| Tool fails (bad path, failing command) | Error text goes back to the LLM, which fixes it |
| LLM rate limit / 5xx | Retried 3x with backoff |
| Pod scaled down / redeployed | Stops taking jobs, finishes running ones (10 min grace) |
| Pod crashes mid-run | Job marked failed (not retried: a half-done run shouldn't replay its edits) |
