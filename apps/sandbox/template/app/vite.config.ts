import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: "0.0.0.0", // reachable from outside the VM
    port: 5173,
    strictPort: true,
    // The preview is opened at https://5173-<sandboxId>.e2b.app, which Vite
    // would otherwise block as an unknown host.
    allowedHosts: true,
  },
});
