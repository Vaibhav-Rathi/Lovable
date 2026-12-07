"use client";

import type { ProjectSummary } from "@repo/shared";
import { Code2, ExternalLink, Eye, MessageSquare, Monitor, Pencil } from "lucide-react";
import Link from "next/link";
import { Logo } from "../ui/logo";
import { StatusBadge } from "../ui/status-badge";
import { UserMenu } from "../ui/user-menu";

export type View = "preview" | "code";
export type MobileTab = "chat" | "app";

function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; icon: typeof Eye }[] }) {
  return (
    <div className="flex rounded-lg border border-line bg-surface p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${value === o.value ? "bg-surface-2 text-white" : "text-muted hover:text-zinc-200"}`}
        >
          <o.icon className="size-3.5" />
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function EditorHeader(props: {
  project: ProjectSummary;
  view: View;
  onView: (v: View) => void;
  mobileTab: MobileTab;
  onMobileTab: (t: MobileTab) => void;
  onRename: () => void;
}) {
  return (
    <header className="relative flex h-14 shrink-0 items-center gap-3 px-3">
      <div className="brand-gradient absolute inset-x-0 bottom-0 h-px opacity-40" />
      <Logo showName={false} />
      <div className="flex min-w-0 items-center gap-2">
        <Link href="/projects" className="hidden text-sm text-muted hover:text-white sm:block">
          Projects
        </Link>
        <span className="hidden text-zinc-600 sm:block">/</span>
        <button onClick={props.onRename} className="group flex min-w-0 items-center gap-1.5 text-sm font-medium" title="Rename">
          <span className="truncate">{props.project.name}</span>
          <Pencil className="size-3 shrink-0 text-muted opacity-0 transition group-hover:opacity-100" />
        </button>
        <StatusBadge status={props.project.status} />
      </div>

      <div className="ml-auto flex items-center gap-2">
        {/* Phone: switch between chat and app. Desktop: switch the right side between preview and code. */}
        <div className="md:hidden">
          <Segmented
            value={props.mobileTab}
            onChange={props.onMobileTab}
            options={[
              { value: "chat", label: "Chat", icon: MessageSquare },
              { value: "app", label: "App", icon: Monitor },
            ]}
          />
        </div>
        <div className={props.mobileTab === "app" ? "" : "hidden md:block"}>
          <Segmented
            value={props.view}
            onChange={props.onView}
            options={[
              { value: "preview", label: "Preview", icon: Eye },
              { value: "code", label: "Code", icon: Code2 },
            ]}
          />
        </div>
        {props.project.previewUrl && (
          <a
            href={props.project.previewUrl}
            target="_blank"
            rel="noreferrer"
            className="hidden items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-xs text-zinc-300 hover:text-white sm:flex"
          >
            <ExternalLink className="size-3.5" /> Open
          </a>
        )}
        <UserMenu />
      </div>
    </header>
  );
}
