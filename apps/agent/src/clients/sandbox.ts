// Talks to our sandbox service (apps/sandbox). The agent never touches E2B directly.
import { INTERNAL_SECRET_HEADER } from "@repo/shared";
import { env } from "../env.js";

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${env.SANDBOX_URL}${path}`, {
    method,
    headers: {
      [INTERNAL_SECRET_HEADER]: env.INTERNAL_SECRET,
      ...(body ? { "content-type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10 * 60_000), // creating + restoring a sandbox can take a while
  });
  const json = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(json.error ?? `sandbox ${method} ${path} failed (${res.status})`);
  return json as T;
}

const p = (projectId: string) => `/projects/${encodeURIComponent(projectId)}`;
const q = (path: string) => `?path=${encodeURIComponent(path)}`;

export const sandbox = {
  start: (projectId: string) =>
    call<{ sandboxId: string; previewUrl: string }>("POST", `${p(projectId)}/sandbox`),

  listFiles: async (projectId: string) =>
    (await call<{ files: string[] }>("GET", `${p(projectId)}/files`)).files,

  readFile: async (projectId: string, path: string) =>
    (await call<{ content: string }>("GET", `${p(projectId)}/file${q(path)}`)).content,

  writeFile: (projectId: string, path: string, content: string) =>
    call("PUT", `${p(projectId)}/file`, { path, content }),

  deleteFile: (projectId: string, path: string) =>
    call("DELETE", `${p(projectId)}/file${q(path)}`),

  exec: (projectId: string, cmd: string) =>
    call<{ exitCode: number; stdout: string; stderr: string }>("POST", `${p(projectId)}/exec`, { cmd }),

  snapshot: (projectId: string) => call<{ s3Key: string | null }>("POST", `${p(projectId)}/snapshot`),
};
