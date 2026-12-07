"use client";

// The big rounded prompt box on the landing page.
import { ArrowUp, LayoutDashboard, ListTodo, Timer, UserRound, Wallet } from "lucide-react";
import { useEffect, useRef, type KeyboardEvent } from "react";
import { APP_NAME } from "../../lib/config";

const SUGGESTIONS = [
  { label: "Todo app", icon: ListTodo, prompt: "A todo app with dark mode, categories and a progress bar" },
  { label: "Pomodoro timer", icon: Timer, prompt: "A pomodoro timer with work/break sessions and a session counter" },
  { label: "Portfolio", icon: UserRound, prompt: "A personal portfolio page with a hero, projects grid and contact section" },
  { label: "Expense tracker", icon: Wallet, prompt: "An expense tracker with categories and a monthly summary" },
  { label: "Dashboard", icon: LayoutDashboard, prompt: "An analytics dashboard with stat cards and charts using sample data" },
];

export function PromptBox(props: {
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  loading: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);

  // Grow with the text (up to a limit).
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 280)}px`;
  }, [props.value]);

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault(); // Enter sends, Shift+Enter makes a new line
      if (props.value.trim() && !props.loading) props.onSubmit();
    }
  };

  return (
    <div className="w-full">
      <div className="rounded-3xl border border-white/10 bg-[#0d0d22]/80 p-4 shadow-[0_20px_80px_-20px_rgba(139,92,246,0.55)] backdrop-blur-xl transition focus-within:border-white/25">
        <textarea
          ref={ref}
          value={props.value}
          onChange={(e) => props.onChange(e.target.value)}
          onKeyDown={onKeyDown}
          rows={3}
          autoFocus
          placeholder={`Ask ${APP_NAME} to create a web app that...`}
          className="max-h-[280px] min-h-24 w-full resize-none bg-transparent px-2 py-1 text-base text-zinc-100 outline-none placeholder:text-zinc-500"
        />
        <div className="flex items-center justify-between px-1 pt-2">
          <span className="text-xs text-zinc-500">Enter to send · Shift + Enter for a new line</span>
          <button
            onClick={props.onSubmit}
            disabled={!props.value.trim() || props.loading}
            aria-label="Send"
            className="grid size-10 place-items-center rounded-full bg-white text-zinc-900 transition hover:scale-105 hover:bg-zinc-100 disabled:scale-100 disabled:bg-white/15 disabled:text-zinc-400"
          >
            <ArrowUp className="size-5" />
          </button>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap justify-center gap-2">
        {SUGGESTIONS.map((s) => (
          <button
            key={s.label}
            onClick={() => props.onChange(s.prompt)}
            className="flex items-center gap-1.5 rounded-full border border-white/10 bg-black/35 px-3.5 py-1.5 text-sm text-zinc-200 backdrop-blur transition hover:border-white/25 hover:bg-black/50 hover:text-white"
          >
            <s.icon className="size-3.5" />
            {s.label}
          </button>
        ))}
      </div>
    </div>
  );
}
