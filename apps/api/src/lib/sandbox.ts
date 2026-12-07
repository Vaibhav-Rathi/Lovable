// Client for our sandbox service (apps/sandbox). api uses it for the preview
// (start early + heartbeat), for deleting projects, and for the read-only code view.
import { INTERNAL_SECRET_HEADER } from "@repo/shared";
import { env } from "../env.js";
import { HttpError } from "./http-error.js";

async function call<T>(method: string, path: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${env.SANDBOX_URL}${path}`, {
      method,
      headers: { [INTERNAL_SECRET_HEADER]: env.INTERNAL_SECRET },
      signal: AbortSignal.timeout(5 * 60_000),
    });
  } catch {
    throw new HttpError(502, "The preview service is not reachable right now.");
  }
  const json = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new HttpError(res.status === 404 ? 404 : 502, json.error ?? "Preview service error");
  return json as T;
}

const p = (projectId: string) => `/projects/${encodeURIComponent(projectId)}`;

export const sandbox = {
  /** Start the sandbox (restoring from S3) or keep the running one alive. */
  ensure: (projectId: string) =>
    call<{ sandboxId: string; previewUrl: string }>("POST", `${p(projectId)}/sandbox`),
  /** Project deleted: kill the sandbox WITHOUT saving, and delete its S3 copy. */
  destroy: (projectId: string) => call<{ killed: boolean; s3Deleted: boolean }>("DELETE", p(projectId)),
  listFiles: async (projectId: string) =>
    (await call<{ files: string[] }>("GET", `${p(projectId)}/files`)).files,
  readFile: async (projectId: string, path: string) =>
    (await call<{ content: string }>("GET", `${p(projectId)}/file?path=${encodeURIComponent(path)}`)).content,
};
