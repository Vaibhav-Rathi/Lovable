"use client";

// Sign up in 3 screens:  email  ->  6-digit code  ->  name + password  ->  logged in.
import { signupCompleteSchema, signupStartSchema, signupVerifySchema, type PublicUser } from "@repo/shared";
import Link from "next/link";
import { Suspense, useState, type FormEvent } from "react";
import { AuthCard, CodeField, ErrorText, Field, SubmitButton, useAfterAuth, useCountdown, useFormAction } from "../../components/auth/auth-ui";
import { api } from "../../lib/api";
import { withNext } from "../../lib/navigation";

type Step = "email" | "code" | "details";

function SignupFlow() {
  const { next, done } = useAfterAuth();
  const { loading, error, setError, run } = useFormAction();
  const resend = useCountdown();
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");

  const sendCode = () =>
    run(async () => {
      const body = signupStartSchema.parse({ email });
      await api("/auth/signup/start", { body });
      setEmail(body.email);
      setCode("");
      resend.start();
      setStep("code");
    });

  const verify = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await api("/auth/signup/verify", { body: signupVerifySchema.parse({ email, code }) });
      setStep("details");
    });
  };

  const finish = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      // The api sets the login cookie here: the user is logged in right away.
      const { user } = await api<{ user: PublicUser }>("/auth/signup/complete", { body: signupCompleteSchema.parse({ name, password }) });
      done(user);
    });
  };

  if (step === "email") {
    return (
      <AuthCard
        title="Create your account"
        subtitle="We'll email you a 6-digit code."
        footer={
          <>
            Already have an account?{" "}
            <Link href={withNext("/login", next)} className="text-white underline-offset-4 hover:underline">
              Log in
            </Link>
          </>
        }
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void sendCode();
          }}
        >
          <Field label="Email" type="email" autoComplete="email" autoFocus required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
          <ErrorText>{error}</ErrorText>
          <SubmitButton loading={loading}>Continue</SubmitButton>
        </form>
      </AuthCard>
    );
  }

  if (step === "code") {
    return (
      <AuthCard title="Check your email" subtitle={<>Enter the 6-digit code we sent to <span className="text-zinc-200">{email}</span>.</>}>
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
    <AuthCard title="Almost done" subtitle={<>Set up your account for <span className="text-zinc-200">{email}</span>.</>}>
      <form className="space-y-4" onSubmit={finish}>
        <Field label="Name" autoComplete="name" autoFocus required value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" />
        <Field label="Password" type="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" />
        <ErrorText>{error}</ErrorText>
        <SubmitButton loading={loading}>Create account</SubmitButton>
      </form>
    </AuthCard>
  );
}

export default function SignupPage() {
  return (
    <Suspense>
      <SignupFlow />
    </Suspense>
  );
}
