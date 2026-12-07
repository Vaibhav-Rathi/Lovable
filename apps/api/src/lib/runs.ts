// Starting an agent run: the one place that decides if a prompt may run, then queues it.
import { prisma, type Project } from "@repo/db";
import { stopFlagKey, type ChatMessage } from "@repo/shared";
import { env } from "../env.js";
import { addMessage, updateProject } from "./chat.js";
import { discardBuffer } from "./code-buffer.js";
import { HttpError } from "./http-error.js";
import { publish } from "./live.js";
import { enqueueRun, redis } from "./queue.js";
import { sandbox } from "./sandbox.js";

const DAY_MS = 24 * 60 * 60_000;
const HISTORY_SIZE = 20; // earlier chat messages the agent gets as context

/** Each USER message is one run. Allow RUNS_PER_DAY in any rolling 24 hours. */
export async function assertUnderDailyLimit(userId: string) {
  const since = new Date(Date.now() - DAY_MS);
  const where = { role: "USER" as const, createdAt: { gte: since }, project: { userId } };
  const used = await prisma.message.count({ where });
  if (used < env.RUNS_PER_DAY) return;

  const oldest = await prisma.message.findFirst({ where, orderBy: { createdAt: "asc" } });
  const freeAt = oldest ? oldest.createdAt.getTime() + DAY_MS : Date.now() + DAY_MS;
  const hours = Math.max(1, Math.ceil((freeAt - Date.now()) / 3_600_000));
  throw new HttpError(
    429,
    `You've used all ${env.RUNS_PER_DAY} runs for the last 24 hours. Next one frees up in about ${hours}h.`,
  );
}

/** Save the user's message and hand the work to an agent pod via the queue. */
export async function startRun(project: Project, userId: string, content: string) {
  await assertUnderDailyLimit(userId);

  // Claim the project: only succeeds if no run is going on. (Atomic, so two quick
  // messages can't both start a run.)
  const claimed = await prisma.project.updateMany({
    where: { id: project.id, status: { not: "RUNNING" } },
    data: { status: "RUNNING" },
  });
  if (claimed.count === 0) {
    throw new HttpError(409, "The agent is still working on your last message. Wait for it to finish.");
  }
  // Fresh run: forget an old Stop press and any half-saved code from a crashed run.
  await redis.del(stopFlagKey(project.id));
  await discardBuffer(project.id);
  await publish(project.id, { type: "status", status: "RUNNING", previewUrl: project.previewUrl });

  const message = await addMessage(project.id, "USER", content);

  // Earlier conversation (no tool logs), oldest first.
  const earlier = await prisma.message.findMany({
    where: { projectId: project.id, id: { lt: message.id }, role: { in: ["USER", "ASSISTANT"] } },
    orderBy: { id: "desc" },
    take: HISTORY_SIZE,
  });
  const history: ChatMessage[] = earlier.reverse().map((m) => ({
    role: m.role === "USER" ? "user" : "assistant",
    content: m.content,
  }));

  // Start the sandbox now, in parallel, so the preview can appear while the job
  // waits in the queue. Fire and forget: the agent will start it anyway if this fails.
  void sandbox
    .ensure(project.id)
    .then(({ sandboxId, previewUrl }) => updateProject(project.id, { sandboxId, previewUrl }))
    .catch((err) => console.warn(`[api] early sandbox start failed: ${err.message}`));

  try {
    await enqueueRun({ projectId: project.id, prompt: content, history });
  } catch (err) {
    console.error("[api] could not queue run", err);
    await updateProject(project.id, { status: "ERROR" });
    throw new HttpError(503, "Could not start the agent right now. Try again in a moment.");
  }

  return message;
}
