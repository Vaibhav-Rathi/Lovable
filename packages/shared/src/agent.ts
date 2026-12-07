import { z } from "zod";

// ---------------------------------------------------------------------------
// api  ──(Redis queue)──▶  agent
// ---------------------------------------------------------------------------

/** Name of the BullMQ queue. api adds jobs to it, agent pods take jobs from it. */
export const AGENT_QUEUE = "agent-runs";

/** One earlier chat message, so the agent knows what was said before. */
export const chatMessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string(),
});

/** The data of one queued job = one user prompt for one project. */
export const agentJobSchema = z.object({
  projectId: z.string().min(1),
  prompt: z.string().min(1),
  history: z.array(chatMessageSchema).default([]),
});

export type ChatMessage = z.infer<typeof chatMessageSchema>;
export type AgentJob = z.infer<typeof agentJobSchema>;

// ---------------------------------------------------------------------------
// agent  ──(POST /internal/projects/:projectId/events)──▶  api
// ---------------------------------------------------------------------------

/** Progress the agent reports while it works. api saves these and shows them in the chat. */
export const agentEventSchema = z.discriminatedUnion("type", [
  /** The sandbox is up; the preview can be shown. */
  z.object({ type: z.literal("started"), previewUrl: z.string() }),
  /** The agent used a tool, e.g. "Wrote src/App.tsx". */
  z.object({ type: z.literal("tool"), tool: z.string(), summary: z.string() }),
  /** The agent wrote a file: its full new content (streamed to the browser, saved to the DB). */
  z.object({ type: z.literal("file"), path: z.string(), content: z.string() }),
  /** The agent deleted a file. */
  z.object({ type: z.literal("file_deleted"), path: z.string() }),
  /** Text from the agent: progress notes and the final answer. */
  z.object({ type: z.literal("message"), content: z.string() }),
  /** Finished: code is saved, preview is up to date. */
  z.object({ type: z.literal("done"), previewUrl: z.string() }),
  /** The user pressed Stop; work so far is saved. */
  z.object({ type: z.literal("stopped") }),
  /** Something broke; the run stopped. */
  z.object({ type: z.literal("error"), error: z.string() }),
]);

export type AgentEvent = z.infer<typeof agentEventSchema>;

// ---------------------------------------------------------------------------
// Stop button: api sets this Redis key, the agent checks it between steps.
// ---------------------------------------------------------------------------

export const stopFlagKey = (projectId: string) => `agent:stop:${projectId}`;
