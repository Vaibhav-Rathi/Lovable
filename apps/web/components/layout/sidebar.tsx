"use client";

// Left sidebar (like lovable.dev): workspace + account menu, New / Search / Projects,
// and the user's projects listed like a chat history.
import type { ProjectSummary } from "@repo/shared";
import { ChevronDown, FolderOpen, LayoutGrid, LogOut, Search, SquarePen, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { APP_NAME } from "../../lib/config";
import { onProjectsChanged } from "../../lib/projects-events";
import { Logo } from "../ui/logo";

const dot: Record<ProjectSummary["status"], string> = {
  RUNNING: "bg-amber-400 animate-pulse",
  IDLE: "bg-emerald-400/70",
  ERROR: "bg-red-400",
};

function WorkspaceMenu() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [open]);

  if (!user) return null;
  const firstName = (user.name ?? user.email).split(" ")[0] || user.email;

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label="Account menu"
        className="flex w-full items-center gap-2.5 rounded-xl border border-line bg-surface px-2.5 py-2 text-left text-sm transition hover:bg-surface-2"
      >
        <span className="brand-gradient grid size-6 shrink-0 place-items-center rounded-md text-xs font-semibold text-white">
          {firstName.charAt(0).toUpperCase()}
        </span>
        <span className="min-w-0 flex-1 truncate font-medium">
          {firstName}&apos;s {APP_NAME}
        </span>
        <ChevronDown className={`size-4 shrink-0 text-muted transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="absolute left-0 right-0 z-40 mt-1.5 overflow-hidden rounded-xl border border-line bg-surface shadow-2xl">
          <div className="border-b border-line px-3 py-2.5">
            <p className="truncate text-sm font-medium">{user.name}</p>
            <p className="truncate text-xs text-muted">{user.email}</p>
          </div>
          <button
            onClick={async () => {
              await logout();
              setOpen(false);
              router.push("/");
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-sm text-zinc-300 hover:bg-surface-2 hover:text-white"
          >
            <LogOut className="size-4" /> Log out
          </button>
        </div>
      )}
    </div>
  );
}

export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState("");

  const load = useCallback(() => {
    api<{ projects: ProjectSummary[] }>("/projects")
      .then((r) => setProjects(r.projects))
      .catch(() => setProjects([]));
  }, []);

  // Refresh on navigation and whenever a project is created / renamed / deleted.
  useEffect(load, [load, pathname]);
  useEffect(() => onProjectsChanged(load), [load]);

  const shown = (projects ?? []).filter((p) => p.name.toLowerCase().includes(query.trim().toLowerCase()));

  const navItem = (active: boolean) =>
    `flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition ${active ? "bg-surface-2 text-white" : "text-zinc-300 hover:bg-surface hover:text-white"}`;

  return (
    <div className="flex h-full flex-col gap-1 p-3">
      <div className="mb-2 px-1 pt-1">
        <Logo showName={false} />
      </div>
      <WorkspaceMenu />

      <nav className="mt-3 space-y-0.5">
        <Link href="/" onClick={onNavigate} className={navItem(pathname === "/")}>
          <SquarePen className="size-4" /> New
        </Link>
        <button onClick={() => setSearching((s) => !s)} className={navItem(searching)}>
          <Search className="size-4" /> Search
        </button>
        {searching && (
          <div className="relative px-1 py-1">
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search projects…"
              className="w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 pr-7 text-sm outline-none placeholder:text-zinc-500 focus:border-brand-3/60"
            />
            {query && (
              <button onClick={() => setQuery("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-white" aria-label="Clear search">
                <X className="size-3.5" />
              </button>
            )}
          </div>
        )}
        <Link href="/projects" onClick={onNavigate} className={navItem(pathname === "/projects")}>
          <LayoutGrid className="size-4" /> Projects
        </Link>
      </nav>

      <p className="mt-5 px-2.5 text-xs font-medium uppercase tracking-wider text-zinc-500">{query ? "Results" : "Recent"}</p>
      <div className="-mx-1 mt-1 min-h-0 flex-1 overflow-y-auto px-1">
        {projects === null ? (
          <div className="space-y-2 px-2.5 py-1">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-4 animate-pulse rounded bg-surface-2" />
            ))}
          </div>
        ) : shown.length === 0 ? (
          <p className="flex items-center gap-2 px-2.5 py-2 text-xs text-zinc-500">
            <FolderOpen className="size-3.5" /> {query ? "No matching projects" : "Your projects will show up here"}
          </p>
        ) : (
          <ul className="space-y-0.5">
            {shown.map((p) => {
              const active = pathname === `/projects/${p.id}`;
              return (
                <li key={p.id}>
                  <Link
                    href={`/projects/${p.id}`}
                    onClick={onNavigate}
                    title={p.name}
                    className={`flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm transition ${active ? "bg-surface-2 text-white" : "text-zinc-400 hover:bg-surface hover:text-zinc-100"}`}
                  >
                    <span className={`size-1.5 shrink-0 rounded-full ${dot[p.status]}`} />
                    <span className="truncate">{p.name}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
