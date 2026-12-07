// One-time (or whenever template/ changes) build of the E2B template.
//   pnpm --filter sandbox template:build
import { existsSync } from "node:fs";
import { defaultBuildLogger, Template } from "e2b";
import { template } from "./template.js";

if (existsSync(".env")) process.loadEnvFile(".env"); // needs E2B_API_KEY

const name = process.env.E2B_TEMPLATE ?? "lovable-vite";

const info = await Template.build(template, name, {
  cpuCount: 2,
  memoryMB: 2048,
  onBuildLogs: defaultBuildLogger(),
});

console.log(`\nTemplate "${name}" built (id: ${info.templateId}).`);
