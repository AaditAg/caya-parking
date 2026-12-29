"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { changePasswordAction, logoutAction, updateProfileAction } from "@/server/actions";
import { leaveTo } from "@/lib/leave";
import { ErrorNote, Field, useAction } from "./ui/forms";

export function AccountForms({ name, email, mobile, villa }: { name: string; email: string; mobile: string; villa: string }) {
  const router = useRouter();
  const profile = useAction();
  const password = useAction();
  const [said, setSaid] = useState("");
  const read = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const d = new FormData(e.currentTarget); return (k: string) => String(d.get(k) ?? ""); };
  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-bold">Account</h1><p className="text-muted">{villa}<br />{email}</p></div>
      <div aria-live="polite">{said && <p className="rounded-xl bg-green-soft px-3 py-2 font-medium text-green">{said}</p>}</div>
      <form className="card space-y-4" onSubmit={(e) => { const v = read(e); void profile.run(() => updateProfileAction({ name: v("name"), mobile: v("mobile") }), () => { setSaid("Your details are saved."); router.refresh(); }); }}>
        <h2 className="font-bold">Your details</h2>
        <Field label="Name" name="name" defaultValue={name} autoComplete="name" required />
        <Field label="Mobile number" name="mobile" type="tel" defaultValue={mobile} autoComplete="tel" required hint="Shared only with a neighbour you have a confirmed booking with." />
        <ErrorNote>{profile.error}</ErrorNote>
        <button className="btn-main" disabled={profile.busy}>Save details</button>
      </form>
      <form className="card space-y-4" onSubmit={(e) => { const form = e.currentTarget; const v = read(e); void password.run(() => changePasswordAction({ current: v("current"), next: v("next") }), () => { form.reset(); setSaid("Your password is changed. Other devices have been logged out."); }); }}>
        <h2 className="font-bold">Change password</h2>
        <Field label="Current password" name="current" type="password" autoComplete="current-password" required />
        <Field label="New password" name="next" type="password" autoComplete="new-password" minLength={10} required hint="At least 10 characters." />
        <ErrorNote>{password.error}</ErrorNote>
        <button className="btn-quiet" disabled={password.busy}>Change password</button>
      </form>
      <Link href="/map?tour=1" className="btn-quiet w-full">Show me the tour again</Link>
      <button type="button" className="btn-quiet w-full" onClick={async () => { await logoutAction(); leaveTo("/"); }}>Log out</button>
    </div>
  );
}
