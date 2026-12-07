"use client";

// Keeps the project's preview sandbox alive while this page is open:
// once on open, every 60s, and whenever the tab becomes visible again.
// If the sandbox had shut down, the api starts it again (code restored from S3)
// and returns its (new) preview URL.
import { useEffect, useState } from "react";
import { api, errorMessage } from "./api";

const EVERY_MS = 60_000;

export function useHeartbeat(projectId: string, enabled: boolean, onPreviewUrl: (url: string) => void) {
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const beat = () =>
      api<{ previewUrl: string }>(`/projects/${projectId}/heartbeat`, { method: "POST" })
        .then((r) => {
          if (!alive) return;
          setError("");
          onPreviewUrl(r.previewUrl);
        })
        .catch((err) => alive && setError(errorMessage(err)));

    void beat();
    const timer = setInterval(beat, EVERY_MS);
    const onVisible = () => document.visibilityState === "visible" && void beat();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [projectId, enabled, onPreviewUrl, attempt]);

  return { error, retry: () => setAttempt((a) => a + 1) };
}
