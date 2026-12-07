// Projects, chat, live stream, stop, preview heartbeat and code. All need a logged-in user.
import { prisma } from "@repo/db";
import { createProjectSchema, renameProjectSchema, sendMessageSchema, stopFlagKey, type ProjectFileDto } from "@repo/shared";
import { Router, type Request } from "express";
import { z } from "zod";
import { addMessage, updateProject } from "../lib/chat.js";
import { bufferedFiles, discardBuffer } from "../lib/code-buffer.js";
import { toMessage, toProject } from "../lib/dto.js";
import { HttpError } from "../lib/http-error.js";
import { openStreams, subscribe } from "../lib/live.js";
import { redis, removeQueuedJobs } from "../lib/queue.js";
import { assertUnderDailyLimit, startRun } from "../lib/runs.js";
import { sandbox } from "../lib/sandbox.js";
import { requireAuth, userIdOf } from "../middleware/auth.js";

export const projectRoutes = Router();
projectRoutes.use(requireAuth);

/** Load a project of the logged-in user. Someone else's project = 404 (don't reveal it exists). */
async function ownProject(req: Request) {
  const id = z.string().min(1).parse(req.params.id);
  const project = await prisma.project.findFirst({ where: { id, userId: userIdOf(req) } });
  if (!project) throw new HttpError(404, "Project not found.");
  return project;
}

/** "Build me a todo app with dark mode, please" -> "Build me a todo app with dark mode" */
function nameFromPrompt(prompt: string) {
  const firstLine = prompt.split("\n")[0]!.trim();
  return firstLine.length > 50 ? `${firstLine.slice(0, 47).trimEnd()}...` : firstLine;
}

// ---- Projects ------------------------------------------------------------------

projectRoutes.get("/", async (req, res) => {
  const projects = await prisma.project.findMany({
    where: { userId: userIdOf(req) },
    orderBy: { updatedAt: "desc" },
  });
  res.json({ projects: projects.map(toProject) });
});

/** The landing-page prompt box: new project + its first run. */
projectRoutes.post("/", async (req, res) => {
  const userId = userIdOf(req);
  const { prompt } = createProjectSchema.parse(req.body);
  await assertUnderDailyLimit(userId); // check before creating an empty project

  const project = await prisma.project.create({ data: { userId, name: nameFromPrompt(prompt) } });
  await startRun(project, userId, prompt);

  const fresh = await prisma.project.findUniqueOrThrow({ where: { id: project.id } });
  res.status(201).json({ project: toProject(fresh) });
});

projectRoutes.get("/:id", async (req, res) => {
  res.json({ project: toProject(await ownProject(req)) });
});

projectRoutes.patch("/:id", async (req, res) => {
  const project = await ownProject(req);
  const { name } = renameProjectSchema.parse(req.body);
  const updated = await prisma.project.update({ where: { id: project.id }, data: { name } });
  res.json({ project: toProject(updated) });
});

/** Delete everything: the sandbox (without saving), the S3 copy, and the database rows. */
projectRoutes.delete("/:id", async (req, res) => {
  const project = await ownProject(req);
  if (project.status === "RUNNING") {
    throw new HttpError(409, "The agent is working on this project. Stop it first, then delete.");
  }
  // Best effort: deleting must work even if the sandbox service is down.
  await sandbox.destroy(project.id).catch((err) => console.warn(`[api] sandbox destroy failed: ${err.message}`));
  await prisma.project.delete({ where: { id: project.id } }); // messages + files go with it (cascade)
  await Promise.all([discardBuffer(project.id), redis.del(stopFlagKey(project.id))]);
  res.status(204).end();
});

// ---- Chat ------------------------------------------------------------------------

/** History, or only messages after ?after=<id>. */
projectRoutes.get("/:id/messages", async (req, res) => {
  const project = await ownProject(req);
  const { after } = z.object({ after: z.coerce.number().int().nonnegative().optional() }).parse(req.query);
  const messages = await prisma.message.findMany({
    where: { projectId: project.id, ...(after !== undefined ? { id: { gt: after } } : {}) },
    orderBy: { id: "asc" },
    take: 500,
  });
  res.json({ messages: messages.map(toMessage), status: project.status, previewUrl: project.previewUrl });
});

/** A follow-up prompt in an existing project. */
projectRoutes.post("/:id/messages", async (req, res) => {
  const project = await ownProject(req);
  const { content } = sendMessageSchema.parse(req.body);
  const message = await startRun(project, userIdOf(req), content);
  res.status(201).json({ message: toMessage(message) });
});

/**
 * Live updates (Server-Sent Events). The browser loads the history first
 * (GET /messages), then keeps this open: new messages, every file the agent writes
 * (with its content), and status changes arrive the moment they happen.
 *   Browser: new EventSource(`${API}/projects/${id}/stream`, { withCredentials: true })
 */
projectRoutes.get("/:id/stream", async (req, res) => {
  const project = await ownProject(req);

  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no", // tell nginx-style proxies not to hold events back
  });
  const send = (data: unknown) => res.write(`data: ${JSON.stringify(data)}\n\n`);

  // Start with the current state, so the page is correct even if it missed something.
  send({ type: "status", status: project.status, previewUrl: project.previewUrl });

  const unsubscribe = subscribe(project.id, send);
  const ping = setInterval(() => res.write(": ping\n\n"), 25_000); // keeps proxies from closing an idle stream
  openStreams.add(res);

  req.on("close", () => {
    clearInterval(ping);
    unsubscribe();
    openStreams.delete(res);
  });
});

/** The Stop button. The agent notices within ~1.5s, saves what it did, and ends the run. */
projectRoutes.post("/:id/stop", async (req, res) => {
  const project = await ownProject(req);
  if (project.status !== "RUNNING") throw new HttpError(409, "The agent isn't running.");

  await redis.set(stopFlagKey(project.id), "1", "EX", 60 * 60);

  // Still waiting in the queue (no agent picked it up yet)? Then just cancel it here.
  if ((await removeQueuedJobs(project.id)) > 0) {
    await redis.del(stopFlagKey(project.id));
    await addMessage(project.id, "ASSISTANT", "Stopped before the agent started.");
    await updateProject(project.id, { status: "IDLE" });
  }
  res.status(202).json({ ok: true });
});

// ---- Preview ---------------------------------------------------------------------

/**
 * The heartbeat. web calls this when the editor opens and every 60s while it stays open.
 * Starts the sandbox if it's gone (restoring code from S3), or keeps it alive if running.
 */
projectRoutes.post("/:id/heartbeat", async (req, res) => {
  const project = await ownProject(req);
  const { sandboxId, previewUrl } = await sandbox.ensure(project.id);
  if (sandboxId !== project.sandboxId || previewUrl !== project.previewUrl) {
    await updateProject(project.id, { sandboxId, previewUrl });
  }
  res.json({ previewUrl });
});

// ---- Code ----------------------------------------------------------------------------

/**
 * Every file the agent has written, from the database (no sandbox needed). While a run
 * is going on, the files written so far in this run (still in Redis) are shown on top.
 */
projectRoutes.get("/:id/code", async (req, res) => {
  const project = await ownProject(req);
  const saved = await prisma.projectFile.findMany({ where: { projectId: project.id } });

  const files = new Map<string, ProjectFileDto>(
    saved.map((f) => [f.path, { path: f.path, content: f.content, updatedAt: f.updatedAt.toISOString() }]),
  );
  for (const [path, content] of await bufferedFiles(project.id)) {
    if (content === null) files.delete(path);
    else files.set(path, { path, content, updatedAt: new Date().toISOString() });
  }
  res.json({ files: [...files.values()].sort((a, b) => a.path.localeCompare(b.path)) });
});

/** Every file in the live sandbox, including untouched template files (starts the sandbox if needed). */
projectRoutes.get("/:id/files", async (req, res) => {
  const project = await ownProject(req);
  res.json({ files: await sandbox.listFiles(project.id) });
});

projectRoutes.get("/:id/file", async (req, res) => {
  const project = await ownProject(req);
  const { path } = z.object({ path: z.string().min(1) }).parse(req.query);
  res.json({ path, content: await sandbox.readFile(project.id, path) });
});
