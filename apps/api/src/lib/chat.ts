// Changing a project or its chat AND telling the browsers about it, in one call.
import { prisma, type MessageRole, type Prisma } from "@repo/db";
import { toMessage } from "./dto.js";
import { publish } from "./live.js";

/** Save a chat message and stream it to everyone watching. */
export async function addMessage(projectId: string, role: MessageRole, content: string) {
  const message = await prisma.message.create({ data: { projectId, role, content } });
  await publish(projectId, { type: "message", message: toMessage(message) });
  return message;
}

/** Update status / preview and stream the new state. */
export async function updateProject(projectId: string, data: Prisma.ProjectUpdateInput) {
  const project = await prisma.project.update({ where: { id: projectId }, data });
  await publish(projectId, { type: "status", status: project.status, previewUrl: project.previewUrl });
  return project;
}
