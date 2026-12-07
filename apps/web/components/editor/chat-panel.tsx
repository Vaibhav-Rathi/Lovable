"use client";

// Left side of the editor: the conversation with the agent, and the message box.
import type { ChatMessageDto } from "@repo/shared";
import { ArrowUp, ChevronDown, Eye, FileCode2, ListTree, Square, Terminal, Trash2, TriangleAlert, Wrench } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { errorMessage } from "../../lib/api";
import { Logo } from "../ui/logo";

// ---- Grouping: consecutive tool steps become one compact block ----------------

type Item = { kind: "message"; message: ChatMessageDto } | { kind: "tools"; id: number; steps: ChatMessageDto[] };

function group(messages: ChatMessageDto[]): Item[] {
  const items: Item[] = [];
  for (const m of messages) {
    const last = items.at(-1);
    if (m.role === "TOOL") {
      if (last?.kind === "tools") last.steps.push(m);
      else items.push({ kind: "tools", id: m.id, steps: [m] });
    } else {
      items.push({ kind: "message", message: m });
    }
  }
  return items;
}

function stepIcon(text: string) {
  if (text.startsWith("Wrote")) return FileCode2;
  if (text.startsWith("Read")) return Eye;
  if (text.startsWith("Ran")) return Terminal;
  if (text.startsWith("Deleted")) return Trash2;
  if (text.startsWith("Listed")) return ListTree;
  return Wrench;
}

function ToolSteps({ steps, live }: { steps: ChatMessageDto[]; live: boolean }) {
  const [open, setOpen] = useState(false);
  const SHOW = 3;
  const visible = open ? steps : steps.slice(-SHOW); // collapsed: only the latest few
  const hidden = steps.length - visible.length;
  const edited = steps.filter((s) => s.content.startsWith("Wrote")).length;

  return (
    <div className="rounded-xl border border-brand-3/25 bg-brand-3/[0.06] text-[13px]">
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center justify-between px-3 py-2 text-left text-muted hover:text-zinc-200">
        <span>
          {steps.length} {steps.length === 1 ? "action" : "actions"}
          {edited > 0 && ` · ${edited} ${edited === 1 ? "file" : "files"} edited`}
        </span>
        <ChevronDown className={`size-4 transition ${open ? "rotate-180" : ""}`} />
      </button>
      <ul className="space-y-1 border-t border-brand-3/20 px-3 py-2">
        {hidden > 0 && <li className="text-xs text-zinc-500">+ {hidden} earlier</li>}
        {visible.map((s, i) => {
          const Icon = stepIcon(s.content);
          const isLatest = live && i === visible.length - 1;
          return (
            <li key={s.id} className={`flex items-center gap-2 ${isLatest ? "text-zinc-200" : "text-zinc-400"}`}>
              <Icon className="size-3.5 shrink-0" />
              <span className="truncate font-mono text-xs">{s.content}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Message({ message }: { message: ChatMessageDto }) {
  if (message.role === "USER") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md border border-brand-3/30 bg-gradient-to-br from-brand-3/30 to-brand-1/20 px-3.5 py-2.5 text-sm">{message.content}</div>
      </div>
    );
  }
  if (message.role === "ERROR") {
    return (
      <div className="flex gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-sm text-red-300">
        <TriangleAlert className="mt-0.5 size-4 shrink-0" />
        <span className="whitespace-pre-wrap">{message.content}</span>
      </div>
    );
  }
  return <div className="whitespace-pre-wrap text-sm leading-relaxed text-zinc-200">{message.content}</div>;
}

// ---- Panel -----------------------------------------------------------------------

export function ChatPanel(props: {
  messages: ChatMessageDto[];
  running: boolean;
  onSend: (content: string) => Promise<void>;
  onStop: () => Promise<unknown>;
}) {
  const items = useMemo(() => group(props.messages), [props.messages]);
  const scroller = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);

  // Follow new messages, unless the user scrolled up to read something.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [items, props.running]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget;
          stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-5"
      >
        {items.length === 0 && !props.running && (
          <div className="mt-10 flex flex-col items-center gap-3 text-center text-sm text-muted">
            <Logo showName={false} />
            Describe what you want to build or change.
          </div>
        )}
        {items.map((item, i) =>
          item.kind === "tools" ? (
            <ToolSteps key={`t${item.id}`} steps={item.steps} live={props.running && i === items.length - 1} />
          ) : (
            <Message key={item.message.id} message={item.message} />
          ),
        )}
        {props.running && <p className="shimmer-text text-sm font-medium">Thinking…</p>}
      </div>

      <ChatInput running={props.running} onSend={props.onSend} onStop={props.onStop} />
    </div>
  );
}

function ChatInput({ running, onSend, onStop }: { running: boolean; onSend: (c: string) => Promise<void>; onStop: () => Promise<unknown> }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 320)}px`;
  }, [text]);

  async function send() {
    const content = text.trim();
    if (!content || running || busy) return;
    setBusy(true);
    setError("");
    try {
      await onSend(content);
      setText("");
    } catch (err) {
      setError(errorMessage(err)); // e.g. daily limit reached
    } finally {
      setBusy(false);
    }
  }

  async function stop() {
    setBusy(true);
    try {
      await onStop();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void send();
    }
  };

  return (
    <div className="p-3 pt-2">
      {error && <p className="mb-2 px-1 text-xs text-red-400">{error}</p>}
      <div className="rounded-2xl border border-line bg-surface p-3 shadow-[0_10px_40px_-15px_rgba(139,92,246,0.45)] transition focus-within:border-brand-3/50">
        <textarea
          ref={ref}
          rows={4}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={running ? "The agent is working… you can stop it." : "Ask for a change…"}
          className="max-h-[320px] min-h-28 w-full resize-none bg-transparent px-1.5 py-1 text-[15px] leading-relaxed outline-none placeholder:text-zinc-500"
        />
        <div className="flex items-center justify-between pt-1">
          <span className="pl-1.5 text-xs text-zinc-500">{running ? "Press ■ to stop" : "Enter to send · Shift + Enter for a new line"}</span>
          {running ? (
            <button
              onClick={() => void stop()}
              disabled={busy}
              aria-label="Stop"
              title="Stop the agent"
              className="grid size-9 place-items-center rounded-full bg-zinc-200 text-zinc-900 hover:bg-white disabled:opacity-50"
            >
              <Square className="size-3.5 fill-current" />
            </button>
          ) : (
            <button
              onClick={() => void send()}
              disabled={!text.trim() || busy}
              aria-label="Send"
              className="brand-gradient grid size-9 place-items-center rounded-full text-white transition hover:scale-105 disabled:scale-100 disabled:bg-none disabled:bg-white/10 disabled:text-zinc-500"
            >
              <ArrowUp className="size-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
