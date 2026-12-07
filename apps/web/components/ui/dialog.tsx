"use client";

// Minimal modal dialogs: a confirm box and a one-field text prompt.
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "./button";

function Modal({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-sm" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-sm rounded-2xl border border-line bg-surface p-5 shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}

export function ConfirmDialog(props: {
  open: boolean;
  title: string;
  message: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  loading?: boolean;
  error?: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal open={props.open} onClose={props.onClose}>
      <h2 className="text-base font-semibold">{props.title}</h2>
      <div className="mt-2 text-sm text-muted">{props.message}</div>
      {props.error && <p className="mt-3 text-sm text-red-400">{props.error}</p>}
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={props.onClose}>
          Cancel
        </Button>
        <Button variant={props.danger ? "danger" : "primary"} loading={props.loading} onClick={props.onConfirm}>
          {props.confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}

export function PromptDialog(props: {
  open: boolean;
  title: string;
  initialValue: string;
  confirmLabel: string;
  loading?: boolean;
  error?: string;
  onConfirm: (value: string) => void;
  onClose: () => void;
}) {
  const [value, setValue] = useState(props.initialValue);
  useEffect(() => {
    if (props.open) setValue(props.initialValue);
  }, [props.open, props.initialValue]);

  return (
    <Modal open={props.open} onClose={props.onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          props.onConfirm(value);
        }}
      >
        <h2 className="text-base font-semibold">{props.title}</h2>
        <input
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="mt-4 w-full rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm outline-none focus:border-zinc-500"
        />
        {props.error && <p className="mt-3 text-sm text-red-400">{props.error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={props.onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={props.loading} disabled={!value.trim()}>
            {props.confirmLabel}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
