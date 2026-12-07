// Config for the Prisma CLI (migrate, generate, studio). Not used at runtime.
import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";

// Load packages/db/.env (built into Node, no dotenv needed).
if (existsSync(".env")) process.loadEnvFile(".env");

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    // Migrations use Neon's DIRECT url (not the -pooler one).
    url: process.env.DIRECT_URL,
  },
});
