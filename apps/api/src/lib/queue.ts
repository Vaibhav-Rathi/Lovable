// The api's side of the job queue: it only ADDS jobs. Agent pods take them.
import { AGENT_QUEUE, type AgentJob } from "@repo/shared";
import { Queue } from "bullmq";
import { Redis } from "ioredis";
import { env } from "../env.js";

export const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });

export const agentQueue = new Queue<AgentJob>(AGENT_QUEUE, { connection: redis });

export async function enqueueRun(job: AgentJob) {
  await agentQueue.add("run", job, {
    removeOnComplete: 100, // keep the last 100 finished jobs in Redis for debugging
    removeOnFail: 500,
  });
}

/** Remove this project's jobs that are still waiting (not yet taken by an agent pod). */
export async function removeQueuedJobs(projectId: string) {
  const jobs = await agentQueue.getJobs(["waiting", "prioritized", "delayed"]);
  const mine = jobs.filter((job) => job?.data.projectId === projectId);
  await Promise.all(mine.map((job) => job.remove()));
  return mine.length;
}
