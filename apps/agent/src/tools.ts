// The tools the LLM can use. Each one is a thin wrapper over a sandbox-service route.
//
// Two halves:
//   1. TOOLS        - the descriptions we send to the LLM (name + JSON schema)
//   2. runTool()    - what actually happens when the LLM calls one
import type { AgentEvent } from "@repo/shared";
import { z } from "zod";
import { sandbox } from "./clients/sandbox.js";
import type { ToolDefinition } from "./llm.js";

const tool = (name: string, description: string, properties: Record<string, unknown>, required: string[]): ToolDefinition => ({
  type: "function",
  function: {
    name,
    description,
    parameters: { type: "object", properties, required, additionalProperties: false },
  },
});

const path = { type: "string", description: "Path relative to the app folder, e.g. src/App.tsx" };

export const TOOLS: ToolDefinition[] = [
  tool("list_files", "List every file in the app (node_modules excluded).", {}, []),
  tool("read_file", "Read a file's full content.", { path }, ["path"]),
  tool(
    "write_file",
    "Create or overwrite a file with its COMPLETE new content (no partial edits). Parent folders are created automatically. The preview hot-reloads.",
    { path, content: { type: "string", description: "The full file content" } },
    ["path", "content"],
  ),
  tool("delete_file", "Delete a file.", { path }, ["path"]),
  tool(
    "run_command",
    "Run a shell command in the app folder and get its exit code and output. Use for `npm install <pkg>` and for checking your work with `npx tsc --noEmit`. Never start the dev server: it is already running.",
    { command: { type: "string", description: "e.g. npm install react-router" } },
    ["command"],
  ),
];

// ---- Running a tool --------------------------------------------------------

const schemas = {
  list_files: z.object({}),
  read_file: z.object({ path: z.string().min(1) }),
  write_file: z.object({ path: z.string().min(1), content: z.string() }),
  delete_file: z.object({ path: z.string().min(1) }),
  run_command: z.object({ command: z.string().min(1) }),
};

export type ToolResult = {
  /** Goes back to the LLM. */
  output: string;
  /** Short line for the chat, e.g. "Wrote src/App.tsx". */
  summary: string;
  /** Extra event for the api: the file's new content, so it can stream + save it. */
  event?: AgentEvent;
};

/**
 * Run one tool call. Never throws: any problem (bad arguments, missing file,
 * failed command) is returned as text, so the LLM can read it and fix its mistake.
 */
export async function runTool(projectId: string, name: string, rawArgs: string): Promise<ToolResult> {
  if (!(name in schemas)) {
    return { output: `Error: unknown tool "${name}".`, summary: `Unknown tool ${name}` };
  }

  let args: unknown;
  try {
    args = JSON.parse(rawArgs || "{}");
  } catch {
    return { output: "Error: tool arguments were not valid JSON.", summary: `Bad arguments for ${name}` };
  }

  try {
    switch (name) {
      case "list_files": {
        const files = await sandbox.listFiles(projectId);
        return { output: files.join("\n"), summary: "Listed files" };
      }
      case "read_file": {
        const { path } = schemas.read_file.parse(args);
        return { output: await sandbox.readFile(projectId, path), summary: `Read ${path}` };
      }
      case "write_file": {
        const { path, content } = schemas.write_file.parse(args);
        await sandbox.writeFile(projectId, path, content);
        return {
          output: `Wrote ${path} (${content.length} chars).`,
          summary: `Wrote ${path}`,
          event: { type: "file", path, content },
        };
      }
      case "delete_file": {
        const { path } = schemas.delete_file.parse(args);
        await sandbox.deleteFile(projectId, path);
        return { output: `Deleted ${path}.`, summary: `Deleted ${path}`, event: { type: "file_deleted", path } };
      }
      case "run_command": {
        const { command } = schemas.run_command.parse(args);
        const r = await sandbox.exec(projectId, command);
        const output = [`exit code: ${r.exitCode}`, r.stdout && `stdout:\n${r.stdout}`, r.stderr && `stderr:\n${r.stderr}`]
          .filter(Boolean)
          .join("\n");
        return { output, summary: `Ran \`${command}\`${r.exitCode === 0 ? "" : ` (exit ${r.exitCode})`}` };
      }
    }
  } catch (err) {
    const message = err instanceof z.ZodError ? z.prettifyError(err) : (err as Error).message;
    return { output: `Error: ${message}`, summary: `${name} failed` };
  }
  return { output: "Error: unreachable", summary: name };
}
