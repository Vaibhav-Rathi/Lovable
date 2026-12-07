"use client";

// The editor: chat on the left, live preview / code on the right.
import Link from "next/link";
import { useState } from "react";
import { errorMessage } from "../../lib/api";
import { useRequireAuth } from "../../lib/auth";
import { useHeartbeat } from "../../lib/use-heartbeat";
import { notifyProjectsChanged } from "../../lib/projects-events";
import { useProject } from "../../lib/use-project";
import { PromptDialog } from "../ui/dialog";
import { PageSpinner } from "../ui/spinner";
import { ChatPanel } from "./chat-panel";
import { CodePane } from "./code-pane";
import { EditorHeader, type MobileTab, type View } from "./editor-header";
import { PreviewPane } from "./preview-pane";

export function Editor({ projectId }: { projectId: string }) {
  const user = useRequireAuth();
  const p = useProject(projectId, Boolean(user));
  const heartbeat = useHeartbeat(projectId, Boolean(user && p.project), p.setPreviewUrl);

  const [view, setView] = useState<View>("preview");
  const [mobileTab, setMobileTab] = useState<MobileTab>("chat");
  const [renaming, setRenaming] = useState(false);
  const [renameBusy, setRenameBusy] = useState(false);
  const [renameError, setRenameError] = useState("");

  if (p.notFound) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 text-center">
        <h1 className="text-xl font-semibold">Project not found</h1>
        <p className="text-sm text-muted">It may have been deleted, or it belongs to another account.</p>
        <Link href="/projects" className="mt-2 text-sm text-white underline-offset-4 hover:underline">
          Back to your projects
        </Link>
      </div>
    );
  }
  if (!user || !p.project) return <PageSpinner />;

  const running = p.project.status === "RUNNING";

  return (
    <div className="flex h-dvh flex-col bg-bg">
      <EditorHeader
        project={p.project}
        view={view}
        onView={setView}
        mobileTab={mobileTab}
        onMobileTab={setMobileTab}
        onRename={() => {
          setRenameError("");
          setRenaming(true);
        }}
      />

      <div className="flex min-h-0 flex-1">
        {/* Chat: ~40% of the width (min 420px, max 640px). Preview/code takes the rest. */}
        <aside className={`min-h-0 w-full flex-col md:flex md:w-[42%] md:min-w-[420px] md:max-w-[640px] md:shrink-0 xl:w-[38%] ${mobileTab === "chat" ? "flex" : "hidden"}`}>
          <ChatPanel messages={p.messages} running={running} onSend={p.send} onStop={p.stop} />
        </aside>
        <section className={`min-h-0 min-w-0 flex-1 p-2 md:block md:pl-0 ${mobileTab === "app" ? "block" : "hidden"}`}>
          <div className="h-full overflow-hidden rounded-2xl border border-line bg-surface">
          {view === "preview" ? (
            <PreviewPane previewUrl={p.project.previewUrl} status={p.project.status} heartbeatError={heartbeat.error} onRetry={heartbeat.retry} />
          ) : (
            <CodePane projectId={projectId} files={p.files} changed={p.changed} running={running} />
          )}
          </div>
        </section>
      </div>

      <PromptDialog
        open={renaming}
        title="Rename project"
        initialValue={p.project.name}
        confirmLabel="Save"
        loading={renameBusy}
        error={renameError}
        onClose={() => setRenaming(false)}
        onConfirm={async (name) => {
          setRenameBusy(true);
          try {
            await p.rename(name);
            setRenaming(false);
            notifyProjectsChanged();
          } catch (err) {
            setRenameError(errorMessage(err));
          } finally {
            setRenameBusy(false);
          }
        }}
      />
    </div>
  );
}
