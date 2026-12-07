import { existsSync } from "node:fs";
import { z } from "zod";

// Load apps/api/.env into process.env (built into Node, no dotenv needed).
// NOTE: index.ts imports this file FIRST, so DATABASE_URL is set before @repo/db loads.
if (existsSync(".env")) process.loadEnvFile(".env");

// Validate env at startup: if a key is missing or wrong, crash now with a clear message.
const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().default(4000),
  WEB_ORIGIN: z.string().default("http://localhost:3000"),
  // Behind a load balancer/ingress, how many proxies to trust for the client IP (rate limits). 0 locally.
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),

  DATABASE_URL: z.url(),
  JWT_SECRET: z.string().min(32),

  REDIS_URL: z.string().default("redis://localhost:6379"),
  SANDBOX_URL: z.url(),
  INTERNAL_SECRET: z.string().min(16),

  EMAIL_HOST: z.string(),
  EMAIL_PORT: z.coerce.number().default(587),
  EMAIL_USER: z.string(),
  EMAIL_PASSWORD: z.string(),
  EMAIL_FROM: z.string().optional(),

  RUNS_PER_DAY: z.coerce.number().int().positive().default(20),
});

export const env = envSchema.parse(process.env);
export const isProd = env.NODE_ENV === "production";
