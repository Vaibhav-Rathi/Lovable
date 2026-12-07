// Safety net for runs that die without telling us (e.g. an agent pod crashed or was killed).
// Redis notices the job stopped, marks it failed, and we turn that into an error message,
// so the project doesn't stay "RUNNING" forever.
import { prisma } from "@repo/db";
import { AGENT_QUEUE, stopFlagKey, type AgentJob } from "@repo/shared";
import { Job, QueueEvents } from "bullmq";
import { Redis } from "ioredis";
import { env } from "./env.js";
import { addMessage, updateProject } from "./lib/chat.js";
import { commitFiles } from "./lib/code-buffer.js";
import { agentQueue, redis } from "./lib/queue.js";

export function watchFailedRuns() {
  // QueueEvents needs its own Redis connection (it blocks while waiting for events).
  const events = new QueueEvents(AGENT_QUEUE, {
    connection: new Redis(env.REDIS_URL, { maxRetriesPerRequest: null }),
  });

  events.on("failed", async ({ jobId, failedReason }) => {
    try {
      const job = await Job.fromId<AgentJob>(agentQueue, jobId);
      const projectId = job?.data.projectId;
      if (!projectId) return;
      // Only if still RUNNING: when the agent could report the error itself, it already did.
      const project = await prisma.project.findUnique({ where: { id: projectId } });
      if (project?.status !== "RUNNING") return;

      console.warn(`[api] run for project ${projectId} failed: ${failedReason}`);
      await commitFiles(projectId); // keep whatever code it wrote before dying
      await redis.del(stopFlagKey(projectId));
      await addMessage(projectId, "ERROR", "The agent stopped unexpectedly. Send your message again to retry.");
      await updateProject(projectId, { status: "ERROR" });
    } catch (err) {
      console.error("[api] handling failed job", err);
    }
  });

  return events;
}
