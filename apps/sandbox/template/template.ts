// The E2B "template" = the disk image every sandbox starts from.
// It already contains a Vite + React + Tailwind app with node_modules installed,
// and starts the dev server on boot, so a new project is ready in seconds.
import { Template, waitForPort } from "e2b";
import { APP_DIR, APP_PORT } from "../src/constants.js";

export const template = Template()
  .fromNodeImage("24")
  .setUser("user")
  .setWorkdir(APP_DIR)
  .copy("app", APP_DIR) // the files in apps/sandbox/template/app
  .runCmd("npm install")
  // Runs every time a sandbox boots. The sandbox counts as "ready" once port 5173 is open.
  .setStartCmd("npm run dev", waitForPort(APP_PORT));
