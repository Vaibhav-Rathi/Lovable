"use client";

// Landing page: "What's the vision?" + prompt box, on a colorful dark panel.
// Only logged-in users can create a project. A logged-out visitor's prompt is kept,
// they sign up / log in, and come back here, where the project is created for them.
import type { ProjectSummary } from "@repo/shared";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AppShell } from "../components/layout/app-shell";
import { PromptBox } from "../components/projects/prompt-box";
import { Spinner } from "../components/ui/spinner";
import { api, errorMessage } from "../lib/api";
import { useAuth } from "../lib/auth";
import { clearPendingPrompt, readPendingPrompt, savePendingPrompt, withNext } from "../lib/navigation";
import { notifyProjectsChanged } from "../lib/projects-events";

export default function Home() {
  const { user } = useAuth();
  const router = useRouter();
  const [prompt, setPrompt] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const resumed = useRef(false);

  async function create(text: string) {
    setError("");
    setCreating(true);
    try {
      const { project } = await api<{ project: ProjectSummary }>("/projects", { body: { prompt: text } });
      notifyProjectsChanged();
      router.push(`/projects/${project.id}`);
    } catch (err) {
      setError(errorMessage(err));
      setCreating(false);
    }
  }

  function submit() {
    const text = prompt.trim();
    if (!text) return;
    if (!user) {
      // Not logged in: remember the prompt, sign up, come back here.
      savePendingPrompt(text);
      router.push(withNext("/signup", "/"));
      return;
    }
    void create(text);
  }

  // Back from sign-up / log-in with a saved prompt? Create the project now.
  useEffect(() => {
    if (!user || resumed.current) return;
    resumed.current = true;
    const pending = readPendingPrompt();
    if (pending) {
      clearPendingPrompt();
      setPrompt(pending);
      void create(pending);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once when the user becomes known
  }, [user]);

  const firstName = user ? (user.name ?? user.email).split(" ")[0] : null;

  return (
    <AppShell panelClassName="vision-bg">
      <div className="mx-auto flex min-h-full max-w-3xl flex-col items-center justify-center px-5 py-16">
        <h1 className="text-center text-4xl font-semibold tracking-tight drop-shadow-sm sm:text-5xl">
          {firstName ? (
            <>What&apos;s the vision, {firstName}?</>
          ) : (
            <>
              Build something <span className="brand-text">amazing</span>
            </>
          )}
        </h1>
        <p className="mt-4 text-center text-lg text-zinc-300/80">Create apps and websites by chatting with AI</p>

        <div className="mt-10 w-full">
          {creating ? (
            <div className="flex flex-col items-center gap-3 rounded-3xl border border-white/10 bg-black/40 p-12 text-sm text-zinc-300 backdrop-blur-xl">
              <Spinner />
              Setting up your project…
            </div>
          ) : (
            <PromptBox value={prompt} onChange={setPrompt} onSubmit={submit} loading={creating} />
          )}
          {error && <p className="mt-3 text-center text-sm text-red-300">{error}</p>}
        </div>
      </div>
    </AppShell>
  );
}
