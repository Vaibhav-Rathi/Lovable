import { env, s3Enabled } from "./env.js"; // must be first: loads .env
import { INTERNAL_SECRET_HEADER, type HealthResponse } from "@repo/shared";
import express, { type ErrorRequestHandler, type RequestHandler } from "express";
import { ZodError } from "zod";
import { routes } from "./routes.js";
import { HttpError, recoverRunningSandboxes, snapshotAll } from "./sandbox-manager.js";

const app = express();
app.use(express.json({ limit: "5mb" }));

app.get("/health", (_req, res) => {
  const body: HealthResponse = { service: "sandbox", status: "ok", time: new Date().toISOString() };
  res.json(body);
});

// Only our own services (api, agent) may use this service.
const requireInternalSecret: RequestHandler = (req, res, next) => {
  if (req.header(INTERNAL_SECRET_HEADER) !== env.INTERNAL_SECRET) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  next();
};

app.use(requireInternalSecret, routes);

// Express 5 sends errors thrown in async routes here.
const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof ZodError) {
    res.status(400).json({ error: "Invalid request", issues: err.issues });
    return;
  }
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  console.error("[sandbox] unexpected error", err);
  res.status(500).json({ error: err instanceof Error ? err.message : "Internal error" });
};
app.use(errorHandler);

const server = app.listen(env.PORT, async () => {
  console.log(`[sandbox] listening on http://localhost:${env.PORT}`);
  console.log(`[sandbox] template=${env.E2B_TEMPLATE} s3=${s3Enabled ? "on" : "off (snapshots skipped)"}`);
  await recoverRunningSandboxes().catch((err) => console.error("[sandbox] recovery failed", err));
});

// Before this service stops (deploy, Ctrl+C), save every running project.
// The sandboxes keep running; the next instance re-attaches to them on boot.
let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[sandbox] ${signal}: saving all sandboxes before exit`);
  server.close();
  await snapshotAll();
  process.exit(0);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
