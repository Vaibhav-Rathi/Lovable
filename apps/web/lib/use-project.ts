"use client";

// Everything the editor knows about one project, kept live.
//
//   1. load:   project + full chat history + saved code          (GET requests)
//   2. listen: live stream of what happens next                    (EventSource /stream)
//   3. if the stream drops and reconnects: fetch what we missed     (GET messages?after=<last id>)
import type { ChatMessageDto, ProjectFileDto, ProjectSummary, StreamEvent } from "@repo/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, API_URL, ApiRequestError } from "./api";
import { useAuth } from "./auth";

/** enabled = false until we know someone is logged in (no point asking the api before that). */
export function useProject(projectId: string, enabled: boolean) {
  const { setUser } = useAuth();
  const [project, setProject] = useState<ProjectSummary | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [messages, setMessages] = useState<ChatMessageDto[]>([]);
  /** Code written by the agent: path -> content (null = deleted). Updated live. */
  const [files, setFiles] = useState<Map<string, string | null>>(new Map());
  /** Paths the agent changed since the page opened (for a "changed" dot in the code view). */
  const [changed, setChanged] = useState<Set<string>>(new Set());
  const lastId = useRef(0);

  /** Add messages, skipping ones we already have (the stream and a fetch can overlap). */
  const addMessages = useCallback((incoming: ChatMessageDto[]) => {
    if (incoming.length === 0) return;
    setMessages((prev) => {
      const seen = new Set(prev.map((m) => m.id));
      const merged = [...prev, ...incoming.filter((m) => !seen.has(m.id))].sort((a, b) => a.id - b.id);
      lastId.current = merged.at(-1)?.id ?? lastId.current;
      return merged;
    });
  }, []);

  const handleError = useCallback(
    (err: unknown) => {
      if (err instanceof ApiRequestError && err.status === 401) setUser(null); // session ended -> login
      if (err instanceof ApiRequestError && err.status === 404) setNotFound(true);
    },
    [setUser],
  );

  /** Fetch messages after the last one we have, plus the current status. */
  const catchUp = useCallback(async () => {
    try {
      const r = await api<{ messages: ChatMessageDto[]; status: ProjectSummary["status"]; previewUrl: string | null }>(
        `/projects/${projectId}/messages?after=${lastId.current}`,
      );
      addMessages(r.messages);
      setProject((p) => (p ? { ...p, status: r.status, previewUrl: r.previewUrl } : p));
    } catch (err) {
      handleError(err);
    }
  }, [projectId, addMessages, handleError]);

  // 1. Initial load.
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    Promise.all([
      api<{ project: ProjectSummary }>(`/projects/${projectId}`),
      api<{ messages: ChatMessageDto[] }>(`/projects/${projectId}/messages`),
      api<{ files: ProjectFileDto[] }>(`/projects/${projectId}/code`),
    ])
      .then(([p, m, c]) => {
        if (cancelled) return;
        setProject(p.project);
        addMessages(m.messages);
        setFiles(new Map(c.files.map((f) => [f.path, f.content])));
      })
      .catch(handleError);
    return () => {
      cancelled = true;
    };
  }, [enabled, projectId, addMessages, handleError]);

  // 2. Live stream (starts once the project is loaded).
  const loaded = project !== null;
  useEffect(() => {
    if (!loaded) return;
    const es = new EventSource(`${API_URL}/projects/${projectId}/stream`, { withCredentials: true });
    let opened = false;

    es.onopen = () => {
      // First open: we just loaded everything. Re-opens (after a drop): fetch what we missed.
      if (opened) void catchUp();
      opened = true;
    };

    es.onmessage = (e) => {
      const event = JSON.parse(e.data) as StreamEvent;
      switch (event.type) {
        case "status":
          setProject((p) => (p ? { ...p, status: event.status, previewUrl: event.previewUrl } : p));
          break;
        case "message":
          addMessages([event.message]);
          break;
        case "file":
          setFiles((f) => new Map(f).set(event.path, event.content));
          setChanged((c) => new Set(c).add(event.path));
          break;
        case "file_deleted":
          setFiles((f) => new Map(f).set(event.path, null));
          setChanged((c) => new Set(c).add(event.path));
          break;
      }
    };

    // The browser reconnects by itself. If it gave up (CLOSED), the server refused us:
    // ask the api why (logged out? project deleted?).
    es.onerror = () => {
      if (es.readyState === EventSource.CLOSED) void catchUp();
    };

    return () => es.close();
  }, [loaded, projectId, addMessages, catchUp]);

  // ---- Actions ---------------------------------------------------------------

  const send = useCallback(
    async (content: string) => {
      const { message } = await api<{ message: ChatMessageDto }>(`/projects/${projectId}/messages`, { body: { content } });
      addMessages([message]);
      setProject((p) => (p ? { ...p, status: "RUNNING" } : p));
    },
    [projectId, addMessages],
  );

  const stop = useCallback(() => api(`/projects/${projectId}/stop`, { method: "POST" }), [projectId]);

  const rename = useCallback(
    async (name: string) => {
      const r = await api<{ project: ProjectSummary }>(`/projects/${projectId}`, { method: "PATCH", body: { name } });
      setProject(r.project);
    },
    [projectId],
  );

  const setPreviewUrl = useCallback((previewUrl: string) => {
    setProject((p) => (p && p.previewUrl !== previewUrl ? { ...p, previewUrl } : p));
  }, []);

  return { project, notFound, messages, files, changed, send, stop, rename, setPreviewUrl };
}
