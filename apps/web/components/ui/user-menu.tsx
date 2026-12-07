"use client";

// Top-right: avatar with a small menu when logged in, otherwise Log in / Get started.
import { FolderOpen, LogOut } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "../../lib/auth";

export function UserMenu() {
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

  if (user === undefined) return <div className="h-8 w-8" />;

  if (!user) {
    return (
      <div className="flex items-center gap-2 text-sm">
        <Link href="/login" className="rounded-lg px-3 py-1.5 text-zinc-300 hover:text-white">
          Log in
        </Link>
        <Link href="/signup" className="rounded-lg bg-white px-3 py-1.5 font-medium text-zinc-900 hover:bg-zinc-200">
          Get started
        </Link>
      </div>
    );
  }

  const initial = (user.name ?? user.email).charAt(0).toUpperCase();
  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="brand-gradient grid size-8 place-items-center rounded-full text-sm font-semibold text-white"
        aria-label="Account menu"
      >
        {initial}
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-2 w-56 overflow-hidden rounded-xl border border-line bg-surface shadow-2xl">
          <div className="border-b border-line px-3 py-2.5">
            <p className="truncate text-sm font-medium">{user.name}</p>
            <p className="truncate text-xs text-muted">{user.email}</p>
          </div>
          <Link href="/projects" onClick={() => setOpen(false)} className="flex items-center gap-2 px-3 py-2 text-sm text-zinc-300 hover:bg-surface-2 hover:text-white">
            <FolderOpen className="size-4" /> My projects
          </Link>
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
