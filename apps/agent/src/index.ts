import { env } from "./env.js"; // must be first: loads .env
import type { HealthResponse } from "@repo/shared";
import express from "express";
import { closeStopWatcher } from "./stop.js";
import { startWorker } from "./worker.js";

// The agent has NO public API. It only pulls jobs from the Redis queue.
// This small HTTP server exists only so Kubernetes can check the pod is alive.
const app = express();
app.get("/health", (_req, res) => {
  const body: HealthResponse = { service: "agent", status: "ok", time: new Date().toISOString() };
  res.json(body);
});
const server = app.listen(env.PORT, () => {
  console.log(`[agent] health check on http://localhost:${env.PORT}/health`);
});

const worker = startWorker();
console.log(`[agent] worker started: model=${env.OPENROUTER_MODEL}, concurrency=${env.WORKER_CONCURRENCY}`);

// Kubernetes sends SIGTERM before stopping a pod (deploy, scale down).
// worker.close() stops taking new jobs and WAITS for the running ones to finish.
let stopping = false;
async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  console.log(`[agent] ${signal}: finishing running jobs, taking no new ones...`);
  await worker.close();
  await closeStopWatcher();
  server.close();
  process.exit(0);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
