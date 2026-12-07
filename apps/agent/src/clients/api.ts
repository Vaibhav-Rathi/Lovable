// Reports progress to our main backend (apps/api), which saves it in the database
// and shows it in the chat. The agent itself never touches the database.
import { INTERNAL_SECRET_HEADER, type AgentEvent } from "@repo/shared";
import { env } from "../env.js";

/**
 * Best effort: if api is down, log a warning but let the agent keep working.
 * (Losing a progress line is better than throwing away a half-built app.)
 */
export async function report(projectId: string, event: AgentEvent) {
  console.log(`[agent] [${projectId}] ${describe(event)}`);
  try {
    const res = await fetch(`${env.API_URL}/internal/projects/${encodeURIComponent(projectId)}/events`, {
      method: "POST",
      headers: { "content-type": "application/json", [INTERNAL_SECRET_HEADER]: env.INTERNAL_SECRET },
      body: JSON.stringify(event),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) console.warn(`[agent] api rejected event (${res.status})`);
  } catch (err) {
    console.warn(`[agent] could not reach api: ${(err as Error).message}`);
  }
}

function describe(e: AgentEvent) {
  switch (e.type) {
    case "started":
      return `started, preview: ${e.previewUrl}`;
    case "tool":
      return `🔧 ${e.summary}`;
    case "message":
      return `💬 ${e.content}`;
    case "file":
      return `📄 ${e.path} (${e.content.length} chars)`;
    case "file_deleted":
      return `🗑️ ${e.path}`;
    case "done":
      return `✅ done, preview: ${e.previewUrl}`;
    case "stopped":
      return "⏹️ stopped by the user";
    case "error":
      return `❌ ${e.error}`;
  }
}
