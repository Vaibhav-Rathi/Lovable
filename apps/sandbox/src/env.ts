import { existsSync } from "node:fs";
import { z } from "zod";

// Load apps/sandbox/.env into process.env (built into Node, no dotenv needed).
if (existsSync(".env")) process.loadEnvFile(".env");

const minutes = (n: number) => n * 60_000;

const envSchema = z.object({
  PORT: z.coerce.number().default(7000),
  INTERNAL_SECRET: z.string().min(16),

  // --- E2B ---
  E2B_API_KEY: z.string().startsWith("e2b_"),
  E2B_TEMPLATE: z.string().default("lovable-vite"),
  // No request for this long -> save to S3 and kill the sandbox.
  SANDBOX_IDLE_MS: z.coerce.number().default(minutes(10)),
  // Hobby plan: a sandbox can live at most 60 min. We retire it at 55 min ourselves
  // so there is time to save the code first. (Pro plan: up to 24h.)
  SANDBOX_MAX_LIFETIME_MS: z.coerce.number().default(minutes(55)),

  // --- AWS S3 (optional until Phase 6: without these, snapshots are skipped) ---
  AWS_ACCESS_KEY_ID: z.string().optional(),
  AWS_SECRET_ACCESS_KEY: z.string().optional(),
  AWS_REGION: z.string().optional(),
  S3_BUCKET: z.string().optional(),
});

export const env = envSchema.parse(process.env);

export const s3Enabled = Boolean(
  env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY && env.AWS_REGION && env.S3_BUCKET,
);
