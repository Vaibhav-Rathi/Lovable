"use client";

// Right side of the editor (Code tab): the project's files, read-only, updating live.
//
// Files the agent wrote come from the database + the live stream (props.files).
// Untouched template files (main.tsx, index.html...) are listed and read from the sandbox.
import { ChevronRight, FileCode2, Folder } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { api } from "../../lib/api";
import { highlight } from "../../lib/highlight";
import { Spinner } from "../ui/spinner";

const HIDDEN = new Set(["package-lock.json"]);

type TreeNode = { name: string; path: string; children: TreeNode[]; isFile: boolean };

function buildTree(paths: string[]): TreeNode[] {
  const root: TreeNode = { name: "", path: "", children: [], isFile: false };
  for (const path of paths) {
    let node = root;
    path.split("/").forEach((part, i, parts) => {
      const isFile = i === parts.length - 1;
      let child = node.children.find((c) => c.name === part && c.isFile === isFile);
      if (!child) {
        child = { name: part, path: parts.slice(0, i + 1).join("/"), children: [], isFile };
        node.children.push(child);
      }
      node = child;
    });
  }
  const sort = (n: TreeNode) => {
    n.children.sort((a, b) => Number(a.isFile) - Number(b.isFile) || a.name.localeCompare(b.name)); // folders first
    n.children.forEach(sort);
  };
  sort(root);
  return root.children;
}

function Tree({ nodes, depth, selected, changed, onSelect }: { nodes: TreeNode[]; depth: number; selected: string; changed: Set<string>; onSelect: (p: string) => void }) {
  return (
    <ul>
      {nodes.map((n) =>
        n.isFile ? (
          <li key={n.path}>
            <button
              onClick={() => onSelect(n.path)}
              style={{ paddingLeft: 12 + depth * 14 }}
              className={`flex w-full items-center gap-1.5 py-1 pr-2 text-left text-[13px] ${selected === n.path ? "bg-surface-2 text-white" : "text-zinc-400 hover:text-zinc-200"}`}
            >
              <FileCode2 className="size-3.5 shrink-0" />
              <span className="truncate">{n.name}</span>
              {changed.has(n.path) && <span className="ml-auto size-1.5 shrink-0 rounded-full bg-amber-400" title="Changed by the agent" />}
            </button>
          </li>
        ) : (
          <li key={n.path}>
            <div style={{ paddingLeft: 12 + depth * 14 }} className="flex items-center gap-1.5 py-1 text-[13px] text-zinc-500">
              <ChevronRight className="size-3 rotate-90" />
              <Folder className="size-3.5" />
              {n.name}
            </div>
            <Tree nodes={n.children} depth={depth + 1} selected={selected} changed={changed} onSelect={onSelect} />
          </li>
        ),
      )}
    </ul>
  );
}

export function CodePane({ projectId, files, changed, running }: { projectId: string; files: Map<string, string | null>; changed: Set<string>; running: boolean }) {
  const [sandboxPaths, setSandboxPaths] = useState<string[]>([]);
  const [fetched, setFetched] = useState<Record<string, string>>({}); // template files read from the sandbox
  const [selected, setSelected] = useState("src/App.tsx");
  const [html, setHtml] = useState("");
  const [loadingFile, setLoadingFile] = useState(false);

  // All files in the sandbox (refreshed after each run).
  useEffect(() => {
    if (running) return;
    api<{ files: string[] }>(`/projects/${projectId}/files`)
      .then((r) => setSandboxPaths(r.files))
      .catch(() => {});
  }, [projectId, running]);

  const paths = useMemo(() => {
    const all = new Set(sandboxPaths);
    for (const [p, content] of files) {
      if (content === null) all.delete(p);
      else all.add(p);
    }
    return [...all].filter((p) => !HIDDEN.has(p)).sort();
  }, [sandboxPaths, files]);

  const tree = useMemo(() => buildTree(paths), [paths]);
  const content = files.get(selected) ?? fetched[selected];

  // Not written by the agent? Read it from the sandbox once.
  useEffect(() => {
    if (content !== undefined || !paths.includes(selected)) return;
    setLoadingFile(true);
    api<{ content: string }>(`/projects/${projectId}/file?path=${encodeURIComponent(selected)}`)
      .then((r) => setFetched((f) => ({ ...f, [selected]: r.content })))
      .catch(() => setFetched((f) => ({ ...f, [selected]: "// Could not load this file." })))
      .finally(() => setLoadingFile(false));
  }, [projectId, selected, content, paths]);

  useEffect(() => setHtml(""), [selected]); // don't show the previous file while the next one loads

  useEffect(() => {
    if (content === undefined || content === null) return;
    let cancelled = false;
    void highlight(content, selected).then((h) => !cancelled && setHtml(h));
    return () => {
      cancelled = true;
    };
  }, [content, selected]);

  return (
    <div className="flex h-full min-h-0">
      <aside className="w-60 shrink-0 overflow-y-auto border-r border-line py-2">
        {paths.length === 0 ? (
          <div className="flex justify-center p-4">
            <Spinner />
          </div>
        ) : (
          <Tree nodes={tree} depth={0} selected={selected} changed={changed} onSelect={setSelected} />
        )}
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center justify-between border-b border-line px-4 py-2 text-xs text-muted">
          <span className="truncate font-mono">{selected}</span>
          <span>Read-only</span>
        </div>
        <div className="code-view min-h-0 flex-1 overflow-auto">
          {loadingFile || (content !== undefined && !html) ? (
            <div className="flex justify-center p-8">
              <Spinner />
            </div>
          ) : content === undefined ? (
            <p className="p-6 text-sm text-muted">Select a file.</p>
          ) : (
            <div dangerouslySetInnerHTML={{ __html: html }} />
          )}
        </div>
      </div>
    </div>
  );
}
