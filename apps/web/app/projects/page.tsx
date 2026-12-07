"use client";

// All of the user's projects: open, rename, delete.
import type { ProjectSummary } from "@repo/shared";
import { Plus } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ProjectCard } from "../../components/projects/project-card";
import { AppShell } from "../../components/layout/app-shell";
import { ConfirmDialog, PromptDialog } from "../../components/ui/dialog";
import { PageSpinner } from "../../components/ui/spinner";
import { api, errorMessage } from "../../lib/api";
import { useRequireAuth } from "../../lib/auth";
import { notifyProjectsChanged } from "../../lib/projects-events";

export default function ProjectsPage() {
  const user = useRequireAuth();
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [error, setError] = useState("");
  const [renaming, setRenaming] = useState<ProjectSummary | null>(null);
  const [deleting, setDeleting] = useState<ProjectSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState("");

  useEffect(() => {
    if (!user) return;
    api<{ projects: ProjectSummary[] }>("/projects")
      .then((r) => setProjects(r.projects))
      .catch((err) => setError(errorMessage(err)));
  }, [user]);

  async function act(action: () => Promise<void>) {
    setBusy(true);
    setDialogError("");
    try {
      await action();
    } catch (err) {
      setDialogError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (!user) return <PageSpinner />;

  return (
    <AppShell>
      <main className="mx-auto max-w-6xl px-5 pb-16 pt-8">
        <div className="mb-6 flex items-center justify-between">
          <h1 className="text-2xl font-semibold tracking-tight">Your projects</h1>
          <Link href="/" className="brand-gradient inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium text-white shadow-lg shadow-brand-3/20 transition hover:opacity-90">
            <Plus className="size-4" /> New project
          </Link>
        </div>

        {error && <p className="text-sm text-red-400">{error}</p>}
        {!projects && !error && <PageSpinner />}
        {projects?.length === 0 && (
          <div className="rounded-2xl border border-dashed border-line p-12 text-center">
            <p className="font-medium">No projects yet</p>
            <p className="mt-1 text-sm text-muted">Describe an app on the home page and the AI will build it.</p>
            <Link href="/" className="mt-4 inline-block text-sm text-white underline-offset-4 hover:underline">
              Start building →
            </Link>
          </div>
        )}
        {projects && projects.length > 0 && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {projects.map((p) => (
              <ProjectCard
                key={p.id}
                project={p}
                onRename={() => {
                  setDialogError("");
                  setRenaming(p);
                }}
                onDelete={() => {
                  setDialogError("");
                  setDeleting(p);
                }}
              />
            ))}
          </div>
        )}
      </main>

      <PromptDialog
        open={renaming !== null}
        title="Rename project"
        initialValue={renaming?.name ?? ""}
        confirmLabel="Save"
        loading={busy}
        error={dialogError}
        onClose={() => setRenaming(null)}
        onConfirm={(name) =>
          act(async () => {
            const r = await api<{ project: ProjectSummary }>(`/projects/${renaming!.id}`, { method: "PATCH", body: { name } });
            setProjects((list) => list?.map((x) => (x.id === r.project.id ? r.project : x)) ?? null);
            setRenaming(null);
            notifyProjectsChanged();
          })
        }
      />

      <ConfirmDialog
        open={deleting !== null}
        title="Delete project?"
        message={
          <>
            <span className="text-zinc-200">{deleting?.name}</span> and all its code and chat history will be permanently deleted.
          </>
        }
        confirmLabel="Delete"
        danger
        loading={busy}
        error={dialogError}
        onClose={() => setDeleting(null)}
        onConfirm={() =>
          act(async () => {
            await api(`/projects/${deleting!.id}`, { method: "DELETE" });
            setProjects((list) => list?.filter((x) => x.id !== deleting!.id) ?? null);
            setDeleting(null);
            notifyProjectsChanged();
          })
        }
      />
    </AppShell>
  );
}
