"use client";

// Page frame for the landing page and the projects page.
//   Logged in:  sidebar on the left + the page in a rounded panel (like lovable.dev).
//   Logged out: simple top header + the page.
import { Menu } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useAuth } from "../../lib/auth";
import { AppHeader } from "../ui/app-header";
import { Logo } from "../ui/logo";
import { PageSpinner } from "../ui/spinner";
import { Sidebar } from "./sidebar";

export function AppShell({ children, panelClassName = "bg-surface" }: { children: ReactNode; panelClassName?: string }) {
  const { user } = useAuth();
  const [drawer, setDrawer] = useState(false);
  const pathname = usePathname();
  useEffect(() => setDrawer(false), [pathname]);

  if (user === undefined) return <PageSpinner />;

  if (!user) {
    return (
      <div className={`relative min-h-screen overflow-hidden ${panelClassName}`}>
        <AppHeader />
        {children}
      </div>
    );
  }

  return (
    <div className="flex h-dvh bg-bg">
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 md:block">
        <Sidebar />
      </aside>

      {/* Phone: sidebar as a drawer */}
      {drawer && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 bg-black/60" onClick={() => setDrawer(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 border-r border-line bg-bg">
            <Sidebar onNavigate={() => setDrawer(false)} />
          </aside>
        </div>
      )}

      <main className="flex min-w-0 flex-1 flex-col p-2 md:pl-0">
        <div className={`relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-line ${panelClassName}`}>
          <div className="flex items-center gap-3 p-3 md:hidden">
            <button onClick={() => setDrawer(true)} aria-label="Open menu" className="grid size-9 place-items-center rounded-lg bg-black/30 text-zinc-200">
              <Menu className="size-5" />
            </button>
            <Logo />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        </div>
      </main>
    </div>
  );
}
