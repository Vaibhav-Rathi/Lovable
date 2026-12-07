// Called by agent pods (never by browsers): progress reports for a run.
// Each event is saved (DB, or Redis for code until the run ends) AND streamed to the browser.
import { prisma } from "@repo/db";
import { agentEventSchema, stopFlagKey } from "@repo/shared";
import { Router } from "express";
import { z } from "zod";
import { addMessage, updateProject } from "../lib/chat.js";
import { bufferFile, commitFiles } from "../lib/code-buffer.js";
import { HttpError } from "../lib/http-error.js";
import { publish } from "../lib/live.js";
import { redis } from "../lib/queue.js";

export const internalRoutes = Router();
// (requireInternal runs before this router, in index.ts, so strangers can't even send a body.)

/** The run is over: save its code to the DB and forget the Stop flag. */
async function finishRun(projectId: string) {
  await commitFiles(projectId);
  await redis.del(stopFlagKey(projectId));
}

internalRoutes.post("/projects/:id/events", async (req, res) => {
  const projectId = z.string().min(1).parse(req.params.id);
  const event = agentEventSchema.parse(req.body);

  const project = await prisma.project.findUnique({ where: { id: projectId } });
  if (!project) throw new HttpError(404, "Project not found"); // e.g. deleted mid-run

  switch (event.type) {
    case "started":
      await updateProject(projectId, { previewUrl: event.previewUrl });
      break;
    case "tool":
      await addMessage(projectId, "TOOL", event.summary);
      break;
    case "message":
      await addMessage(projectId, "ASSISTANT", event.content);
      break;
    case "file":
      await bufferFile(projectId, event.path, event.content); // Redis now, DB when the run ends
      await publish(projectId, { type: "file", path: event.path, content: event.content });
      break;
    case "file_deleted":
      await bufferFile(projectId, event.path, null);
      await publish(projectId, { type: "file_deleted", path: event.path });
      break;
    case "done":
      await finishRun(projectId);
      await updateProject(projectId, { status: "IDLE", previewUrl: event.previewUrl });
      break;
    case "stopped":
      await finishRun(projectId);
      await addMessage(projectId, "ASSISTANT", "Stopped. The changes made so far are kept.");
      await updateProject(projectId, { status: "IDLE" });
      break;
    case "error":
      await finishRun(projectId);
      await addMessage(projectId, "ERROR", `Something went wrong: ${event.error}`);
      await updateProject(projectId, { status: "ERROR" });
      break;
  }
  res.json({ ok: true });
});
