import { existsSync } from "node:fs";
import { z } from "zod";

// Load apps/agent/.env into process.env (built into Node, no dotenv needed).
// In Kubernetes there is no .env file: the values come from a Secret / ConfigMap.
if (existsSync(".env")) process.loadEnvFile(".env");

// Validate env at startup: if a key is missing or wrong, crash now with a clear message.
const envSchema = z.object({
  PORT: z.coerce.number().default(5000),

  // --- LLM ---
  OPENROUTER_API_KEY: z.string().startsWith("sk-or-"),
  OPENROUTER_MODEL: z.string().default("anthropic/claude-opus-5.5"),
  /** Safety limit: the most LLM calls one run may make. */
  MAX_STEPS: z.coerce.number().int().positive().default(25),

  // --- Queue ---
  REDIS_URL: z.string().default("redis://localhost:6379"),
  /** How many jobs ONE pod works on at the same time. Scale further with more pods. */
  WORKER_CONCURRENCY: z.coerce.number().int().positive().default(2),

  // --- Our other services ---
  SANDBOX_URL: z.url(),
  API_URL: z.url(),
  INTERNAL_SECRET: z.string().min(16),
});

export const env = envSchema.parse(process.env);
