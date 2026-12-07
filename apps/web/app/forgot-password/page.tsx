"use client";

// Forgot password in 3 screens:  email  ->  6-digit code  ->  new password  ->  logged in.
import { passwordForgotSchema, passwordResetSchema, passwordVerifySchema, type PublicUser } from "@repo/shared";
import Link from "next/link";
import { Suspense, useState, type FormEvent } from "react";
import { AuthCard, CodeField, ErrorText, Field, SubmitButton, useAfterAuth, useCountdown, useFormAction } from "../../components/auth/auth-ui";
import { api } from "../../lib/api";
import { withNext } from "../../lib/navigation";

type Step = "email" | "code" | "password";

function ForgotFlow() {
  const { next, done } = useAfterAuth();
  const { loading, error, setError, run } = useFormAction();
  const resend = useCountdown();
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");

  const sendCode = () =>
    run(async () => {
      const body = passwordForgotSchema.parse({ email });
      await api("/auth/password/forgot", { body });
      setEmail(body.email);
      setCode("");
      resend.start();
      setStep("code");
    });

  const verify = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await api("/auth/password/verify", { body: passwordVerifySchema.parse({ email, code }) });
      setStep("password");
    });
  };

  const save = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const { user } = await api<{ user: PublicUser }>("/auth/password/reset", { body: passwordResetSchema.parse({ password }) });
      done(user);
    });
  };

  const backToLogin = (
    <>
      Remembered it?{" "}
      <Link href={withNext("/login", next)} className="text-white underline-offset-4 hover:underline">
        Log in
      </Link>
    </>
  );

  if (step === "email") {
    return (
      <AuthCard title="Reset your password" subtitle="Enter your email and we'll send you a code." footer={backToLogin}>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void sendCode();
          }}
        >
          <Field label="Email" type="email" autoComplete="email" autoFocus required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
          <ErrorText>{error}</ErrorText>
          <SubmitButton loading={loading}>Send code</SubmitButton>
        </form>
      </AuthCard>
    );
  }

  if (step === "code") {
    return (
      <AuthCard
        title="Check your email"
        subtitle={<>If an account exists for <span className="text-zinc-200">{email}</span>, we sent it a 6-digit code.</>}
        footer={backToLogin}
      >
        <form className="space-y-4" onSubmit={verify}>
          <CodeField value={code} onChange={setCode} />
          <ErrorText>{error}</ErrorText>
          <SubmitButton loading={loading}>Verify</SubmitButton>
        </form>
        <div className="mt-5 flex justify-between text-sm text-muted">
          <button type="button" onClick={() => { setError(""); setStep("email"); }} className="hover:text-white">
            ← Change email
          </button>
          <button type="button" disabled={resend.left > 0 || loading} onClick={() => void sendCode()} className="hover:text-white disabled:opacity-50 disabled:hover:text-muted">
            {resend.left > 0 ? `Resend in ${resend.left}s` : "Send a new code"}
          </button>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Choose a new password" subtitle="You'll be logged in, and logged out everywhere else.">
      <form className="space-y-4" onSubmit={save}>
        <Field label="New password" type="password" autoComplete="new-password" autoFocus required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" />
        <ErrorText>{error}</ErrorText>
        <SubmitButton loading={loading}>Save and log in</SubmitButton>
      </form>
    </AuthCard>
  );
}

export default function ForgotPasswordPage() {
  return (
    <Suspense>
      <ForgotFlow />
    </Suspense>
  );
}
