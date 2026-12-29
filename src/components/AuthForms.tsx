"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { loginAction, registerAction, requestResetAction, resetPasswordAction } from "@/server/actions";
import { ErrorNote, Field, useAction } from "./ui/forms";

const values = (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  const data = new FormData(e.currentTarget);
  return (k: string) => String(data.get(k) ?? "");
};

export function LoginForm() {
  const router = useRouter();
  const { busy, error, run } = useAction();
  return (
    <form method="post" className="space-y-4" onSubmit={(e) => { const v = values(e); void run(() => loginAction({ email: v("email"), password: v("password") }), () => router.replace("/map")); }}>
      <Field label="Email" name="email" type="email" autoComplete="email" required />
      <Field label="Password" name="password" type="password" autoComplete="current-password" required />
      <ErrorNote>{error}</ErrorNote>
      <button className="btn-main w-full" disabled={busy}>{busy ? "Logging in…" : "Log in"}</button>
      <p className="text-center text-sm text-muted">New here? <Link className="link" href="/register">Create an account</Link></p>
      <p className="text-center text-sm text-muted"><Link className="link" href="/forgot">Forgotten your password?</Link></p>
    </form>
  );
}

const Done = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="card space-y-3 border-green bg-green-soft" role="status"><h2 className="font-bold">{title}</h2>{children}</div>
);

export function RegisterForm() {
  const [sent, setSent] = useState(false);
  const { busy, error, run } = useAction();
  if (sent) return (
    <Done title="Thanks, your sign-up has been sent">
      <p>An admin will check that you live at that villa. Once they approve you, log in with your email and password.</p>
      <Link className="link" href="/login">Go to log in</Link>
    </Done>
  );
  return (
    <form method="post" className="space-y-4" onSubmit={(e) => { const v = values(e); void run(() => registerAction({ villa: Number(v("villa")), name: v("name"), email: v("email"), mobile: v("mobile"), password: v("password"), emailNeeds: v("emailNeeds") === "on" }), () => setSent(true)); }}>
      <Field label="Villa number" name="villa" inputMode="numeric" pattern="[0-9]+" title="Numbers only" autoComplete="off" required hint="An admin will check that you live here." />
      <Field label="Your name" name="name" autoComplete="name" required />
      <Field label="Email" name="email" type="email" autoComplete="email" required />
      <Field label="Mobile number" name="mobile" type="tel" autoComplete="tel" placeholder="050 123 4567" required hint="Seen by admins when they check your sign-up, and by a neighbour once you have a confirmed booking together." />
      <Field label="Password" name="password" type="password" autoComplete="new-password" minLength={10} required hint="At least 10 characters." />
      <label className="card flex items-start gap-3">
        <input type="checkbox" name="emailNeeds" className="mt-0.5 size-5 shrink-0 accent-green" />
        <span><strong>Email me when any neighbour needs parking</strong><br /><span className="text-sm text-muted">Optional. You&apos;ll always see these posts in the app, and we&apos;ll always email you about your own account, requests and bookings.</span></span>
      </label>
      <ErrorNote>{error}</ErrorNote>
      <button className="btn-main w-full" disabled={busy}>{busy ? "Sending…" : "Create my account"}</button>
      <p className="text-sm text-muted">By signing up you agree to the <Link className="link" href="/terms">terms</Link>. See how we use your details in the <Link className="link" href="/privacy">privacy notice</Link>.</p>
      <p className="text-center text-sm text-muted">Already registered? <Link className="link" href="/login">Log in</Link></p>
    </form>
  );
}

export function ForgotForm() {
  const [sent, setSent] = useState(false);
  const { busy, error, run } = useAction();
  if (sent) return <Done title="Check your email"><p>If that email has an account, we&apos;ve sent a link to choose a new password. It works for one hour.</p></Done>;
  return (
    <form method="post" className="space-y-4" onSubmit={(e) => { const v = values(e); void run(() => requestResetAction(v("email")), () => setSent(true)); }}>
      <Field label="Email" name="email" type="email" autoComplete="email" required />
      <ErrorNote>{error}</ErrorNote>
      <button className="btn-main w-full" disabled={busy}>{busy ? "Sending…" : "Email me a link"}</button>
      <p className="text-center text-sm text-muted"><Link className="link" href="/login">Back to log in</Link></p>
    </form>
  );
}

export function ResetForm() {
  const [saved, setSaved] = useState(false);
  const { busy, error, run } = useAction();
  if (saved) return <Done title="Your new password is saved"><Link className="link" href="/login">Log in</Link></Done>;
  return (
    <form method="post" className="space-y-4" onSubmit={(e) => { const v = values(e); void run(() => resetPasswordAction({ token: window.location.hash.slice(1), password: v("password") }), () => setSaved(true)); }}>
      <Field label="New password" name="password" type="password" autoComplete="new-password" minLength={10} required hint="At least 10 characters. You'll be logged out on other devices." />
      <ErrorNote>{error}</ErrorNote>
      <button className="btn-main w-full" disabled={busy}>{busy ? "Saving…" : "Save new password"}</button>
      <p className="text-center text-sm text-muted"><Link className="link" href="/forgot">Get a new link</Link></p>
    </form>
  );
}
