// THE AGENT LOOP.
//
//   ask the LLM ──▶ it wants tools? ──yes──▶ run them, add results ──┐
//        ▲               │ no                                          │
//        │               ▼                                             │
//        │          final answer → save code to S3 → done              │
//        └─────────────────────────────────────────────────────────────┘
//
// The user can press Stop at any time: we notice within ~1.5s (even in the middle
// of an LLM call), save what was done so far, and end the run.
import type { AgentJob } from "@repo/shared";
import { report } from "./clients/api.js";
import { sandbox } from "./clients/sandbox.js";
import { env } from "./env.js";
import { callLlm, type Message } from "./llm.js";
import { firstUserMessage, SYSTEM_PROMPT } from "./prompt.js";
import { stopRequested, watchForStop } from "./stop.js";
import { runTool, TOOLS } from "./tools.js";

export type RunResult = { outcome: "done" | "stopped"; steps: number; costUsd: number };

export async function runAgent({ projectId, prompt, history }: AgentJob): Promise<RunResult> {
  // Stopped while the job was still waiting in the queue? Then don't even start.
  if (await stopRequested(projectId)) {
    await report(projectId, { type: "stopped" });
    return { outcome: "stopped", steps: 0, costUsd: 0 };
  }

  // 1. Make sure the project's sandbox is running (the sandbox service restores it from S3 if needed).
  const { previewUrl } = await sandbox.start(projectId);
  await report(projectId, { type: "started", previewUrl });

  // 2. Build the conversation: rules, earlier chat, then this request + current files.
  const files = await sandbox.listFiles(projectId);
  const messages: Message[] = [
    { role: "system", content: SYSTEM_PROMPT },
    ...history,
    { role: "user", content: firstUserMessage(prompt, files) },
  ];

  const stop = watchForStop(projectId);
  let finalMessage = "";
  let costUsd = 0;
  let step = 0;

  // 3. The loop.
  try {
    while (step < env.MAX_STEPS && !stop.signal.aborted) {
      step++;
      let llm;
      try {
        llm = await callLlm(messages, TOOLS, stop.signal);
      } catch (err) {
        if (stop.signal.aborted) break; // Stop pressed while the LLM was thinking
        throw err;
      }
      const { message, finishReason, usage } = llm;
      messages.push(message); // keep it exactly as received (append-only history = better caching)
      costUsd += usage?.cost ?? 0;
      console.log(
        `[agent] [${projectId}] step ${step}: ${finishReason}, ${usage?.prompt_tokens ?? "?"} in ` +
          `(${usage?.prompt_tokens_details?.cached_tokens ?? 0} cached) / ${usage?.completion_tokens ?? "?"} out`,
      );

      const toolCalls = message.tool_calls ?? [];
      const text = message.content?.trim() ?? "";

      // No tool calls = the model is done talking.
      if (toolCalls.length === 0) {
        if (finishReason === "length") {
          // Cut off mid-answer: ask it to carry on.
          messages.push({ role: "user", content: "Your reply was cut off. Continue where you stopped." });
          continue;
        }
        finalMessage = text;
        break;
      }

      // Text next to tool calls is a progress note ("Now I'll add the header…").
      if (text) await report(projectId, { type: "message", content: text });

      // Run the tools one by one (in order: e.g. write a file, then type-check it).
      for (const call of toolCalls) {
        if (stop.signal.aborted) break;
        const result = await runTool(projectId, call.function.name, call.function.arguments);
        // Every tool call MUST get a matching "tool" message, even if it failed.
        messages.push({ role: "tool", tool_call_id: call.id, content: result.output });
        await report(projectId, { type: "tool", tool: call.function.name, summary: result.summary });
        if (result.event) await report(projectId, result.event); // file content -> api streams + saves it
      }
    }
  } finally {
    stop.dispose();
  }

  // 4. Save the code to S3 now: the code only changes during runs, so this is the moment.
  await sandbox.snapshot(projectId);

  // 5. Tell api how it ended.
  if (stop.signal.aborted) {
    await report(projectId, { type: "stopped" });
    console.log(`[agent] [${projectId}] stopped by the user after ${step} steps, cost $${costUsd.toFixed(4)}`);
    return { outcome: "stopped", steps: step, costUsd };
  }

  if (!finalMessage) {
    finalMessage = `I stopped after ${env.MAX_STEPS} steps before finishing. Send another message and I'll continue.`;
  }
  await report(projectId, { type: "message", content: finalMessage });
  await report(projectId, { type: "done", previewUrl });

  console.log(`[agent] [${projectId}] finished in ${step} steps, cost $${costUsd.toFixed(4)}`);
  return { outcome: "done", steps: step, costUsd };
}
