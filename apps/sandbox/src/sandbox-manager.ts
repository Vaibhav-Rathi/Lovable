// The heart of the sandbox service: one live E2B sandbox per project.
//
// Callers only ever say "project X". This file decides whether that means
// reusing a running sandbox, or creating a new one (and restoring the code from S3).
//
// Life of a sandbox:
//   create ──▶ used (every request pushes the idle timer back) ──▶ idle / too old
//                                                                     │
//                                              save code to S3 ◀──────┘
//                                              kill the sandbox
//
// This service runs 24/7 on our server, so it does NOT matter whether the user's
// browser is still open: the timers below fire either way.
import posix from "node:path/posix";
import { CommandExitError, Sandbox, SandboxNotFoundError, SandboxNotRunningError, TimeoutError } from "e2b";
import { APP_DIR, APP_PORT } from "./constants.js";
import { env } from "./env.js";
import { deleteSnapshot, restoreSnapshot, saveSnapshot } from "./snapshot.js";

/**
 * Extra time we give E2B on top of our own timers. If this service crashes and
 * our timer never fires, E2B still kills the sandbox (the code since the last
 * snapshot is lost, but nothing keeps running and costing money).
 */
const SAFETY_BUFFER_MS = 5 * 60_000;
/** Don't call E2B's setTimeout on every single request; once a minute is plenty. */
const EXTEND_EVERY_MS = 60_000;
/** Cut command output so a noisy `npm install` can't flood the LLM's context. */
const MAX_OUTPUT_CHARS = 20_000;

type LiveSandbox = {
  sandbox: Sandbox;
  projectId: string;
  startedAt: number;
  retireTimer?: NodeJS.Timeout;
  lastExtendedAt: number;
};

/** projectId -> its running sandbox */
const live = new Map<string, LiveSandbox>();
/** projectId -> sandbox currently being created (so 2 parallel calls don't create 2 sandboxes) */
const starting = new Map<string, Promise<LiveSandbox>>();

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

/** E2B says this sandbox no longer exists (it timed out, was killed, or E2B restarted). */
const isGone = (err: unknown) => err instanceof SandboxNotFoundError || err instanceof SandboxNotRunningError;

/**
 * Forget a sandbox that died behind our back (e.g. this computer slept past its timeout).
 * The next request starts a fresh one, with the code restored from S3.
 */
function forget(projectId: string, reason: string) {
  const entry = live.get(projectId);
  if (!entry) return;
  live.delete(projectId);
  clearTimeout(entry.retireTimer);
  console.warn(`[sandbox] forgetting ${entry.sandbox.sandboxId} (project ${projectId}): ${reason}`);
}

/** Get the project's running sandbox, creating (and restoring) one if needed. */
export async function getSandbox(projectId: string): Promise<LiveSandbox> {
  const existing = live.get(projectId);
  if (existing) {
    if (Date.now() < existing.startedAt + env.SANDBOX_MAX_LIFETIME_MS) {
      try {
        await keepAlive(existing);
        return existing;
      } catch (err) {
        if (!isGone(err)) throw err;
        forget(projectId, "E2B says it no longer exists");
      }
    } else {
      // Too old (Hobby plan: 1h max). Save it and start a fresh one.
      await retire(projectId, "max lifetime reached");
    }
  }

  let pending = starting.get(projectId);
  if (!pending) {
    pending = startSandbox(projectId).finally(() => starting.delete(projectId));
    starting.set(projectId, pending);
  }
  return pending;
}

async function startSandbox(projectId: string): Promise<LiveSandbox> {
  console.log(`[sandbox] creating sandbox for project ${projectId}`);
  const sandbox = await Sandbox.create(env.E2B_TEMPLATE, {
    apiKey: env.E2B_API_KEY,
    timeoutMs: env.SANDBOX_IDLE_MS + SAFETY_BUFFER_MS,
    // Tags on the sandbox, so we can find it again after this service restarts.
    metadata: { app: "lovable", projectId },
    // The preview URL is shown in an <iframe> on our website, which can't send
    // E2B's access-token header, so the URL must be public. (The sandbox id in
    // the URL is random and unguessable.)
    network: { allowPublicTraffic: true },
  });

  try {
    await restoreSnapshot(sandbox, projectId);
  } catch (err) {
    await sandbox.kill().catch(() => {});
    throw err;
  }

  const entry: LiveSandbox = { sandbox, projectId, startedAt: Date.now(), lastExtendedAt: 0 };
  live.set(projectId, entry);
  await keepAlive(entry);
  console.log(`[sandbox] project ${projectId} -> ${sandbox.sandboxId} ready at ${previewUrl(entry)}`);
  return entry;
}

/** Called on every request: push back the idle timer (ours and E2B's). */
async function keepAlive(entry: LiveSandbox) {
  const now = Date.now();
  const retireAt = Math.min(now + env.SANDBOX_IDLE_MS, entry.startedAt + env.SANDBOX_MAX_LIFETIME_MS);

  // Our timer: save to S3 + kill.
  clearTimeout(entry.retireTimer);
  entry.retireTimer = setTimeout(() => {
    void retire(entry.projectId, "idle timeout or max lifetime");
  }, retireAt - now);

  // E2B's timer: the safety net, a bit later than ours.
  if (now - entry.lastExtendedAt > EXTEND_EVERY_MS) {
    await entry.sandbox.setTimeout(retireAt + SAFETY_BUFFER_MS - now);
    entry.lastExtendedAt = now;
  }
}

/** Save the project's code to S3, then kill its sandbox. */
export async function retire(projectId: string, reason: string) {
  const entry = live.get(projectId);
  if (!entry) return { s3Key: null };
  live.delete(projectId);
  clearTimeout(entry.retireTimer);

  console.log(`[sandbox] retiring ${entry.sandbox.sandboxId} (project ${projectId}): ${reason}`);
  let s3Key: string | null = null;
  try {
    s3Key = await saveSnapshot(entry.sandbox, projectId);
  } catch (err) {
    console.error(`[sandbox] snapshot FAILED for project ${projectId}`, err);
  }
  await entry.sandbox.kill().catch((err) => console.error("[sandbox] kill failed", err));
  return { s3Key };
}

/** The project is being deleted: kill its sandbox WITHOUT saving, and delete its S3 copy. */
export async function destroy(projectId: string) {
  await starting.get(projectId)?.catch(() => {}); // let a half-started sandbox finish, then remove it
  const entry = live.get(projectId);
  if (entry) {
    live.delete(projectId);
    clearTimeout(entry.retireTimer);
    await entry.sandbox.kill().catch((err) => console.error("[sandbox] kill failed", err));
    console.log(`[sandbox] destroyed ${entry.sandbox.sandboxId} (project ${projectId})`);
  }
  const s3Deleted = await deleteSnapshot(projectId);
  return { killed: Boolean(entry), s3Deleted };
}

/**
 * On boot: re-attach to sandboxes that were running before this service restarted,
 * so their timers (and S3 saves) are not lost.
 */
export async function recoverRunningSandboxes() {
  const paginator = Sandbox.list({
    apiKey: env.E2B_API_KEY,
    query: { metadata: { app: "lovable" }, state: ["running"] },
  });

  while (paginator.hasNext) {
    for (const info of await paginator.nextItems()) {
      const projectId = info.metadata.projectId;
      if (!projectId) continue;

      if (live.has(projectId)) {
        // Two sandboxes for one project: keep the first, kill the extra.
        await Sandbox.kill(info.sandboxId, { apiKey: env.E2B_API_KEY });
        continue;
      }
      const sandbox = await Sandbox.connect(info.sandboxId, { apiKey: env.E2B_API_KEY });
      const entry: LiveSandbox = {
        sandbox,
        projectId,
        startedAt: info.startedAt.getTime(),
        lastExtendedAt: 0,
      };
      live.set(projectId, entry);
      await keepAlive(entry);
      console.log(`[sandbox] recovered ${info.sandboxId} for project ${projectId}`);
    }
  }
}

/** Save every live sandbox to S3 (used on shutdown). Sandboxes keep running. */
export async function snapshotAll() {
  await Promise.allSettled(
    [...live.values()].map((e) => saveSnapshot(e.sandbox, e.projectId)),
  );
}

// ---------------------------------------------------------------------------
// What callers can do with a sandbox
// ---------------------------------------------------------------------------

export function previewUrl(entry: LiveSandbox) {
  return `https://${entry.sandbox.getHost(APP_PORT)}`;
}

export function info(entry: LiveSandbox) {
  return {
    projectId: entry.projectId,
    sandboxId: entry.sandbox.sandboxId,
    previewUrl: previewUrl(entry),
    startedAt: new Date(entry.startedAt).toISOString(),
  };
}

/**
 * Run an operation on the project's sandbox. If the sandbox turns out to be gone,
 * start a fresh one (code restored from S3) and try once more.
 */
async function withSandbox<T>(projectId: string, operation: (sandbox: Sandbox) => Promise<T>): Promise<T> {
  const { sandbox } = await getSandbox(projectId);
  try {
    return await operation(sandbox);
  } catch (err) {
    if (!isGone(err)) throw err;
    forget(projectId, "it disappeared during a request");
    const fresh = await getSandbox(projectId);
    return operation(fresh.sandbox);
  }
}

/** Turn "src/App.tsx" into "/home/user/app/src/App.tsx", refusing anything outside the app. */
function appPath(relativePath: string) {
  const full = posix.normalize(posix.join(APP_DIR, relativePath));
  if (!full.startsWith(APP_DIR + "/")) {
    throw new HttpError(400, `Path must stay inside the app folder: ${relativePath}`);
  }
  return full;
}

export async function listFiles(projectId: string): Promise<string[]> {
  const res = await withSandbox(projectId, (sandbox) =>
    sandbox.commands.run("find . -path ./node_modules -prune -o -path ./.git -prune -o -type f -print", { cwd: APP_DIR }),
  );
  return res.stdout
    .split("\n")
    .filter(Boolean)
    .map((p) => p.replace(/^\.\//, ""))
    .sort();
}

export async function readFile(projectId: string, path: string): Promise<string> {
  const full = appPath(path);
  return withSandbox(projectId, async (sandbox) => {
    if (!(await sandbox.files.exists(full))) throw new HttpError(404, `File not found: ${path}`);
    return sandbox.files.read(full);
  });
}

/** Write a file (folders are created as needed). Vite hot-reloads the preview. */
export async function writeFile(projectId: string, path: string, content: string) {
  const full = appPath(path);
  await withSandbox(projectId, (sandbox) => sandbox.files.write(full, content));
}

export async function deleteFile(projectId: string, path: string) {
  const full = appPath(path);
  await withSandbox(projectId, (sandbox) => sandbox.files.remove(full));
}

/** Run a shell command in the app folder. A non-zero exit code is a normal result, not an error. */
export async function exec(projectId: string, cmd: string, timeoutMs = 2 * 60_000) {
  try {
    const res = await withSandbox(projectId, (sandbox) => sandbox.commands.run(cmd, { cwd: APP_DIR, timeoutMs }));
    return { exitCode: res.exitCode, stdout: clip(res.stdout), stderr: clip(res.stderr) };
  } catch (err) {
    if (err instanceof CommandExitError) {
      return { exitCode: err.exitCode, stdout: clip(err.stdout), stderr: clip(err.stderr) };
    }
    if (err instanceof TimeoutError) {
      return { exitCode: 124, stdout: "", stderr: `Command timed out after ${timeoutMs / 1000}s` };
    }
    throw err;
  }
}

function clip(text: string) {
  return text.length > MAX_OUTPUT_CHARS
    ? `${text.slice(0, MAX_OUTPUT_CHARS)}\n... [cut ${text.length - MAX_OUTPUT_CHARS} chars]`
    : text;
}

/** Save to S3 right now, without killing the sandbox (e.g. after every agent run). */
export async function snapshotNow(projectId: string) {
  return { s3Key: await withSandbox(projectId, (sandbox) => saveSnapshot(sandbox, projectId)) };
}
