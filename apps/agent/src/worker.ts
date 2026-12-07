// The queue worker: takes jobs from Redis and runs the agent loop for each.
//
// Scaling: each pod runs one worker handling WORKER_CONCURRENCY jobs at once.
// Need more throughput? Add pods. Redis makes sure each job goes to exactly one pod.
import { AGENT_QUEUE, agentJobSchema, type AgentJob } from "@repo/shared";
import { Worker } from "bullmq";
import { Redis } from "ioredis";
import { report } from "./clients/api.js";
import { env } from "./env.js";
import { runAgent, type RunResult } from "./loop.js";

export function startWorker() {
  // BullMQ requires maxRetriesPerRequest: null (it handles reconnects itself).
  const connection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });

  const worker = new Worker<AgentJob, RunResult>(
    AGENT_QUEUE,
    async (job) => {
      const data = agentJobSchema.parse(job.data);
      console.log(`[agent] job ${job.id} picked up: project ${data.projectId}`);
      try {
        return await runAgent(data);
      } catch (err) {
        await report(data.projectId, { type: "error", error: (err as Error).message });
        throw err; // marks the job as failed in Redis
      }
    },
    {
      connection,
      concurrency: env.WORKER_CONCURRENCY,
      // If a pod dies mid-run, Redis notices (its lock stops being renewed) and marks the
      // job "stalled". 0 = don't run it again automatically: a half-finished run repeated
      // from the start would redo its edits. The api turns failed jobs into an error message.
      maxStalledCount: 0,
    },
  );

  worker.on("completed", (job) => console.log(`[agent] job ${job.id} completed`));
  worker.on("failed", (job, err) => console.error(`[agent] job ${job?.id} failed: ${err.message}`));
  worker.on("error", (err) => console.error("[agent] worker error", err));

  return worker;
}
