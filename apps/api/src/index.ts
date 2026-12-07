import { env } from "./env.js"; // must be first: loads .env before anything reads process.env
import { prisma } from "@repo/db";
import type { HealthResponse } from "@repo/shared";
import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import { closeLive } from "./lib/live.js";
import { closeMailer, verifyMailer } from "./lib/mailer.js";
import { startOtpCleanup } from "./lib/otp.js";
import { agentQueue, redis } from "./lib/queue.js";
import { requireInternal } from "./middleware/auth.js";
import { errorHandler } from "./middleware/errors.js";
import { watchFailedRuns } from "./queue-events.js";
import { authRoutes } from "./routes/auth.js";
import { internalRoutes } from "./routes/internal.js";
import { projectRoutes } from "./routes/projects.js";

const app = express();

// Behind a load balancer, req.ip would be the balancer's IP; this makes it the user's (for rate limits).
app.set("trust proxy", env.TRUST_PROXY);

// credentials: true = the browser may send our cookies along (web runs on another port/domain).
app.use(cors({ origin: env.WEB_ORIGIN, credentials: true }));
app.use(cookieParser());

// agent -> api only. Secret checked BEFORE reading the body; bodies may be big (whole files).
app.use("/internal", requireInternal, express.json({ limit: "5mb" }), internalRoutes);

app.use(express.json({ limit: "100kb" }));

app.get("/health", (_req, res) => {
  const body: HealthResponse = { service: "api", status: "ok", time: new Date().toISOString() };
  res.json(body);
});

app.use("/auth", authRoutes);
app.use("/projects", projectRoutes);

app.use((_req, res) => {
  res.status(404).json({ error: "Not found" });
});
app.use(errorHandler);

// ---- Start ---------------------------------------------------------------------

const queueEvents = watchFailedRuns();
const cleanupTimer = startOtpCleanup();

const server = app.listen(env.PORT, async () => {
  console.log(`[api] listening on http://localhost:${env.PORT}`);
  // Fail loudly at startup if a dependency is misconfigured.
  await prisma.$queryRaw`SELECT 1`;
  console.log("[api] database connected");
  verifyMailer()
    .then(() => console.log("[api] email (SMTP) login OK"))
    .catch((err) => console.error(`[api] email (SMTP) login FAILED: ${err.message}`));
});

// ---- Graceful shutdown -----------------------------------------------------------
// On deploy / scale-down, Kubernetes sends SIGTERM: stop taking requests, let the
// running ones finish, close every connection cleanly, then exit.

let stopping = false;
async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  console.log(`[api] ${signal}: shutting down...`);
  setTimeout(() => process.exit(1), 10_000).unref(); // never hang forever

  clearInterval(cleanupTimer);
  await closeLive(); // end the open live streams (browsers reconnect to another api copy)
  await new Promise<void>((resolve) => server.close(() => resolve())); // wait for in-flight requests
  await Promise.allSettled([queueEvents.close(), agentQueue.close()]);
  await Promise.allSettled([redis.quit(), prisma.$disconnect()]);
  closeMailer();
  console.log("[api] bye");
  process.exit(0);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
