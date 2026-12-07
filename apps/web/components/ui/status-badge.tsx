import type { ProjectStatus } from "@repo/shared";

const look: Record<ProjectStatus, { label: string; dot: string; text: string }> = {
  RUNNING: { label: "Working", dot: "bg-amber-400 animate-pulse", text: "text-amber-300" },
  IDLE: { label: "Ready", dot: "bg-emerald-400", text: "text-emerald-300" },
  ERROR: { label: "Error", dot: "bg-red-400", text: "text-red-300" },
};

export function StatusBadge({ status }: { status: ProjectStatus }) {
  const s = look[status];
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${s.text}`}>
      <span className={`size-1.5 rounded-full ${s.dot}`} />
      {s.label}
    </span>
  );
}
