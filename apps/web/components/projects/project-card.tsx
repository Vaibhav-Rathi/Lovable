"use client";

import type { ProjectSummary } from "@repo/shared";
import { Ellipsis, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { timeAgo } from "../../lib/time";
import { StatusBadge } from "../ui/status-badge";

export function ProjectCard({
  project,
  onRename,
  onDelete,
}: {
  project: ProjectSummary;
  onRename?: () => void;
  onDelete?: () => void;
}) {
  const [menu, setMenu] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setMenu(false);
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [menu]);

  return (
    <div className="group relative overflow-hidden rounded-2xl border border-line bg-surface transition hover:border-zinc-600">
      <Link href={`/projects/${project.id}`} className="block">
        {/* A colored "thumbnail" made from the project name */}
        <div className="relative aspect-[16/9] overflow-hidden bg-surface-2">
          <div className="brand-gradient absolute inset-0 opacity-20 transition group-hover:opacity-30" />
          <span className="absolute inset-0 grid place-items-center text-4xl font-semibold text-white/80">
            {project.name.charAt(0).toUpperCase()}
          </span>
        </div>
        <div className="p-3.5">
          <p className="truncate text-sm font-medium">{project.name}</p>
          <div className="mt-1.5 flex items-center justify-between">
            <span className="text-xs text-muted">Edited {timeAgo(project.updatedAt)}</span>
            <StatusBadge status={project.status} />
          </div>
        </div>
      </Link>

      {(onRename || onDelete) && (
        <div ref={ref} className="absolute right-2 top-2">
          <button
            onClick={() => setMenu((m) => !m)}
            aria-label="Project actions"
            className="grid size-7 place-items-center rounded-md bg-black/40 text-zinc-200 backdrop-blur transition hover:bg-black/60 hover:text-white focus:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
          >
            <Ellipsis className="size-4" />
          </button>
          {menu && (
            <div className="absolute right-0 z-20 mt-1 w-36 overflow-hidden rounded-lg border border-line bg-surface shadow-xl">
              {onRename && (
                <button onClick={() => { setMenu(false); onRename(); }} className="flex w-full items-center gap-2 px-3 py-2 text-sm text-zinc-300 hover:bg-surface-2 hover:text-white">
                  <Pencil className="size-3.5" /> Rename
                </button>
              )}
              {onDelete && (
                <button onClick={() => { setMenu(false); onDelete(); }} className="flex w-full items-center gap-2 px-3 py-2 text-sm text-red-400 hover:bg-surface-2">
                  <Trash2 className="size-3.5" /> Delete
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
