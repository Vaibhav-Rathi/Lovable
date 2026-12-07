"use client";

// Right side of the editor (Preview tab): the live app, running in its E2B sandbox.
import type { ProjectStatus } from "@repo/shared";
import { ExternalLink, RotateCw, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "../ui/button";
import { Spinner } from "../ui/spinner";

export function PreviewPane(props: {
  previewUrl: string | null;
  status: ProjectStatus;
  heartbeatError: string;
  onRetry: () => void;
}) {
  const [reloadKey, setReloadKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const previousStatus = useRef(props.status);

  // When a run finishes, reload once so the preview surely shows the final code.
  // (While it runs, Vite's hot reload already updates the page live.)
  useEffect(() => {
    if (previousStatus.current === "RUNNING" && props.status !== "RUNNING") setReloadKey((k) => k + 1);
    previousStatus.current = props.status;
  }, [props.status]);

  useEffect(() => setLoading(true), [props.previewUrl, reloadKey]);

  const host = props.previewUrl ? new URL(props.previewUrl).host : "";

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Browser-like toolbar */}
      <div className="flex items-center gap-2 border-b border-line px-3 py-2">
        <button
          onClick={() => setReloadKey((k) => k + 1)}
          disabled={!props.previewUrl}
          title="Reload preview"
          className="grid size-7 place-items-center rounded-md text-muted hover:bg-surface-2 hover:text-white disabled:opacity-40"
        >
          <RotateCw className="size-3.5" />
        </button>
        <div className="flex min-w-0 flex-1 items-center gap-2 rounded-md bg-surface-2 px-3 py-1 text-xs text-muted">
          <span className={`size-1.5 shrink-0 rounded-full ${props.previewUrl ? "bg-emerald-400" : "bg-zinc-600"}`} />
          <span className="truncate font-mono">{host || "starting…"}</span>
        </div>
        <a
          href={props.previewUrl ?? undefined}
          target="_blank"
          rel="noreferrer"
          title="Open in a new tab"
          className={`grid size-7 place-items-center rounded-md text-muted hover:bg-surface-2 hover:text-white ${props.previewUrl ? "" : "pointer-events-none opacity-40"}`}
        >
          <ExternalLink className="size-3.5" />
        </a>
      </div>

      {props.status === "RUNNING" && <div className="brand-gradient h-0.5 w-full animate-pulse" />}

      <div className="relative min-h-0 flex-1 bg-white">
        {props.previewUrl && (
          <iframe
            key={`${props.previewUrl}#${reloadKey}`}
            src={props.previewUrl}
            title="App preview"
            onLoad={() => setLoading(false)}
            className="h-full w-full border-0"
            // The app runs on E2B's domain, so it can't touch our page or cookies.
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals"
          />
        )}

        {(!props.previewUrl || loading) && !props.heartbeatError && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-bg text-sm text-muted">
            <Spinner className="size-6" />
            {props.previewUrl ? "Loading preview…" : "Starting your preview…"}
          </div>
        )}

        {props.heartbeatError && !props.previewUrl && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-bg px-6 text-center text-sm text-muted">
            <TriangleAlert className="size-6 text-amber-400" />
            <p>Couldn&apos;t start the preview: {props.heartbeatError}</p>
            <Button variant="secondary" onClick={props.onRetry}>
              Try again
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
