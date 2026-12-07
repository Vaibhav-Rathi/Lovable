// Add a job to the queue by hand, without the api (for testing the agent on its own).
//   pnpm --filter agent enqueue <projectId> "<prompt>"
import { existsSync } from "node:fs";
import { AGENT_QUEUE, agentJobSchema } from "@repo/shared";
import { Queue } from "bullmq";
import { Redis } from "ioredis";

if (existsSync(".env")) process.loadEnvFile(".env");

const [projectId, prompt] = process.argv.slice(2);
if (!projectId || !prompt) {
  console.error('Usage: pnpm --filter agent enqueue <projectId> "<prompt>"');
  process.exit(1);
}

const connection = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379", { maxRetriesPerRequest: null });
const queue = new Queue(AGENT_QUEUE, { connection });

const job = await queue.add("run", agentJobSchema.parse({ projectId, prompt }), {
  removeOnComplete: 100, // keep the last 100 finished jobs for debugging
  removeOnFail: 100,
});
console.log(`Queued job ${job.id} for project ${projectId}`);

await queue.close();
await connection.quit();
