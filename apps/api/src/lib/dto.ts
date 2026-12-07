// Turn database rows into the JSON shapes web receives (see @repo/shared api.ts).
import type { Message, Project, User } from "@repo/db";
import type { ChatMessageDto, ProjectSummary, PublicUser } from "@repo/shared";

export const toUser = (u: User): PublicUser => ({ id: u.id, email: u.email, name: u.name });

export const toProject = (p: Project): ProjectSummary => ({
  id: p.id,
  name: p.name,
  status: p.status,
  previewUrl: p.previewUrl,
  createdAt: p.createdAt.toISOString(),
  updatedAt: p.updatedAt.toISOString(),
});

export const toMessage = (m: Message): ChatMessageDto => ({
  id: m.id,
  role: m.role,
  content: m.content,
  createdAt: m.createdAt.toISOString(),
});
