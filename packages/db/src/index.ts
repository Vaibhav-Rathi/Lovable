// The ONE place the Prisma client is created. Apps use it like:
//   import { prisma, type User } from "@repo/db";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/client.js";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is not set. Add it to the app's .env file.");
}

// Prisma 7 talks to Postgres through a "driver adapter" (here: node-postgres).
const adapter = new PrismaPg({ connectionString });

// In dev, `tsx watch` reloads the code on every save. Keeping the client on
// globalThis stops us from opening a new pool of DB connections each reload.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = globalForPrisma.prisma ?? new PrismaClient({ adapter });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

// Re-export generated types/enums: User, Project, ProjectStatus, Prisma, ...
export * from "./generated/prisma/client.js";
