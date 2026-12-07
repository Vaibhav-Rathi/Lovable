// HTTP routes. Everything is addressed by projectId: callers never need to know
// whether the sandbox is new, reused, or restored from S3. That is our job.
import { Router } from "express";
import { z } from "zod";
import * as manager from "./sandbox-manager.js";

export const routes = Router();

const projectParams = z.object({ projectId: z.string().min(1) });
const filePathQuery = z.object({ path: z.string().min(1) });
const writeFileBody = z.object({ path: z.string().min(1), content: z.string() });
const execBody = z.object({
  cmd: z.string().min(1),
  timeoutMs: z.number().int().positive().max(10 * 60_000).optional(),
});

/** Start (or reuse) the project's sandbox. Returns the preview URL. */
routes.post("/projects/:projectId/sandbox", async (req, res) => {
  const { projectId } = projectParams.parse(req.params);
  const entry = await manager.getSandbox(projectId);
  res.json(manager.info(entry));
});

/** Save the code to S3 and kill the sandbox. */
routes.delete("/projects/:projectId/sandbox", async (req, res) => {
  const { projectId } = projectParams.parse(req.params);
  res.json(await manager.retire(projectId, "stopped by caller"));
});

/** The project is deleted: kill the sandbox without saving and delete its S3 copy. */
routes.delete("/projects/:projectId", async (req, res) => {
  const { projectId } = projectParams.parse(req.params);
  res.json(await manager.destroy(projectId));
});

/** Save the code to S3 now; the sandbox keeps running. */
routes.post("/projects/:projectId/snapshot", async (req, res) => {
  const { projectId } = projectParams.parse(req.params);
  res.json(await manager.snapshotNow(projectId));
});

/** List all files of the app (without node_modules). */
routes.get("/projects/:projectId/files", async (req, res) => {
  const { projectId } = projectParams.parse(req.params);
  res.json({ files: await manager.listFiles(projectId) });
});

/** Read one file: GET /projects/p1/file?path=src/App.tsx */
routes.get("/projects/:projectId/file", async (req, res) => {
  const { projectId } = projectParams.parse(req.params);
  const { path } = filePathQuery.parse(req.query);
  res.json({ path, content: await manager.readFile(projectId, path) });
});

/** Create or overwrite one file. */
routes.put("/projects/:projectId/file", async (req, res) => {
  const { projectId } = projectParams.parse(req.params);
  const { path, content } = writeFileBody.parse(req.body);
  await manager.writeFile(projectId, path, content);
  res.json({ ok: true, path });
});

/** Delete one file: DELETE /projects/p1/file?path=src/Old.tsx */
routes.delete("/projects/:projectId/file", async (req, res) => {
  const { projectId } = projectParams.parse(req.params);
  const { path } = filePathQuery.parse(req.query);
  await manager.deleteFile(projectId, path);
  res.json({ ok: true, path });
});

/** Run a shell command in the app folder, e.g. "npm install zod". */
routes.post("/projects/:projectId/exec", async (req, res) => {
  const { projectId } = projectParams.parse(req.params);
  const { cmd, timeoutMs } = execBody.parse(req.body);
  res.json(await manager.exec(projectId, cmd, timeoutMs));
});
