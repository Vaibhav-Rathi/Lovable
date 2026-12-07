"use client";

// Building blocks shared by log in, sign up and forgot password.
import type { PublicUser } from "@repo/shared";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { errorMessage } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { safeNext } from "../../lib/navigation";
import { Button } from "../ui/button";
import { Logo } from "../ui/logo";

export function AuthCard({ title, subtitle, children, footer }: { title: string; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-6">
      <div className="hero-glow pointer-events-none absolute -top-40 left-1/2 h-[480px] w-[900px] -translate-x-1/2 opacity-40" />
      <div className="relative w-full max-w-sm">
        <div className="mb-8 flex justify-center">
          <Logo />
        </div>
        <div className="rounded-2xl border border-line bg-surface/80 p-6 shadow-2xl backdrop-blur">
          <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
          {subtitle && <p className="mt-1.5 text-sm text-muted">{subtitle}</p>}
          <div className="mt-6">{children}</div>
        </div>
        {footer && <div className="mt-6 text-center text-sm text-muted">{footer}</div>}
      </div>
    </main>
  );
}

export function Field(props: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const { label, className = "", ...input } = props;
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm text-zinc-300">{label}</span>
      <input
        {...input}
        className={`w-full rounded-lg border border-line bg-surface-2 px-3 py-2.5 text-zinc-100 outline-none placeholder:text-zinc-600 focus:border-zinc-500 ${className}`}
      />
    </label>
  );
}

export function CodeField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <Field
      label="Code"
      inputMode="numeric"
      autoComplete="one-time-code"
      autoFocus
      maxLength={6}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
      placeholder="000000"
      className="text-center font-mono text-xl tracking-[0.5em]"
    />
  );
}

export function SubmitButton({ loading, children }: { loading: boolean; children: ReactNode }) {
  return (
    <Button type="submit" loading={loading} className="w-full py-2.5">
      {children}
    </Button>
  );
}

export function ErrorText({ children }: { children: ReactNode }) {
  return children ? <p className="text-sm text-red-400">{children}</p> : null;
}

/** loading + error state around an async form action. */
export function useFormAction() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  async function run(action: () => Promise<void>) {
    setError("");
    setLoading(true);
    try {
      await action();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }
  return { loading, error, setError, run };
}

/** A 60-second countdown for "Send a new code". */
export function useCountdown() {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  return { left, start: () => setLeft(60) };
}

/**
 * Where to go after logging in: the ?next= page (only if it's on our site).
 * Also: someone already logged in who opens /login is sent there right away.
 */
export function useAfterAuth() {
  const { user, setUser } = useAuth();
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));

  useEffect(() => {
    if (user) router.replace(next);
  }, [user, next, router]);

  return {
    next,
    /** Call with the user the api returned: logs in the app and redirects. */
    done: (u: PublicUser) => setUser(u),
  };
}
