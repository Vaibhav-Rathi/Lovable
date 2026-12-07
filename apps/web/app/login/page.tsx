"use client";

import { loginSchema, type PublicUser } from "@repo/shared";
import Link from "next/link";
import { Suspense, useState, type FormEvent } from "react";
import { AuthCard, ErrorText, Field, SubmitButton, useAfterAuth, useFormAction } from "../../components/auth/auth-ui";
import { api } from "../../lib/api";
import { withNext } from "../../lib/navigation";

function LoginForm() {
  const { next, done } = useAfterAuth();
  const { loading, error, run } = useFormAction();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const { user } = await api<{ user: PublicUser }>("/auth/login", { body: loginSchema.parse({ email, password }) });
      done(user);
    });
  };

  return (
    <AuthCard
      title="Welcome back"
      subtitle="Log in to keep building."
      footer={
        <>
          New here?{" "}
          <Link href={withNext("/signup", next)} className="text-white underline-offset-4 hover:underline">
            Create an account
          </Link>
        </>
      }
    >
      <form className="space-y-4" onSubmit={submit}>
        <Field label="Email" type="email" autoComplete="email" autoFocus required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        <div>
          <Field label="Password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          <div className="mt-2 text-right">
            <Link href={withNext("/forgot-password", next)} className="text-xs text-muted hover:text-white">
              Forgot password?
            </Link>
          </div>
        </div>
        <ErrorText>{error}</ErrorText>
        <SubmitButton loading={loading}>Log in</SubmitButton>
      </form>
    </AuthCard>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
