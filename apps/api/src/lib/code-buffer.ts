// The code the agent writes during a run.
//
// While the run is going: each written file goes into a Redis hash (fast, shared by
// every api copy, survives an api restart). When the run ends (done / stopped / error):
// everything is written to the ProjectFile table in ONE transaction, and the hash is deleted.
import { prisma } from "@repo/db";
import { redis } from "./queue.js";

const key = (projectId: string) => `agent:files:${projectId}`;
const DAY = 24 * 60 * 60;

/** content = null means the file was deleted. */
export async function bufferFile(projectId: string, path: string, content: string | null) {
  await redis.multi().hset(key(projectId), path, JSON.stringify({ content })).expire(key(projectId), DAY).exec();
}

/** Files changed in the current run (path -> content, or null if deleted). */
export async function bufferedFiles(projectId: string) {
  const raw = await redis.hgetall(key(projectId));
  return new Map(Object.entries(raw).map(([path, v]) => [path, (JSON.parse(v) as { content: string | null }).content]));
}

/** Write the buffered files to the database. Returns how many files changed. */
export async function commitFiles(projectId: string) {
  const files = await bufferedFiles(projectId);
  if (files.size === 0) return 0;

  await prisma.$transaction(
    [...files].map(([path, content]) =>
      content === null
        ? prisma.projectFile.deleteMany({ where: { projectId, path } })
        : prisma.projectFile.upsert({
            where: { projectId_path: { projectId, path } },
            create: { projectId, path, content },
            update: { content },
          }),
    ),
  );
  await redis.del(key(projectId));
  console.log(`[api] saved ${files.size} file(s) of project ${projectId} to the database`);
  return files.size;
}

export const discardBuffer = (projectId: string) => redis.del(key(projectId));
