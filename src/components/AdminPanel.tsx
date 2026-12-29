"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { decideSignupAction, eraseUserAction, resetLinkAction, resolveReportAction, setActiveAction, updateVillaAction } from "@/server/actions";
import type { AdminData } from "@/server/admin";
import { PHASE_NAMES } from "@/lib/labels";
import { GATES } from "@/lib/graph";
import { formatDay, formatTime, formatWindow } from "@/lib/time";
import { CommunityMap, type MapHandle, type VillaView } from "./map/CommunityMap";
import { Dialog, ErrorNote, Field, useAction } from "./ui/forms";

const TABS = [["signups", "Sign-ups"], ["residents", "Residents"], ["villas", "Villas"], ["reports", "Reports"]] as const;
type Tab = (typeof TABS)[number][0];

export function AdminPanel({ d, now }: { d: AdminData; now: number }) {
  const [tab, setTab] = useState<Tab>(d.signups.length ? "signups" : "residents");
  const waiting: Partial<Record<Tab, number>> = { signups: d.signups.length, reports: d.reports.filter((r) => r.status === "open").length };
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Admin</h1>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Admin sections">
        {TABS.map(([key, label]) => <button key={key} type="button" className="chip" aria-pressed={tab === key} onClick={() => setTab(key)}>{label}{waiting[key] ? ` (${waiting[key]})` : ""}</button>)}
      </div>
      {tab === "residents" && <Residents d={d} />}
      {tab === "signups" && <Signups d={d} now={now} />}
      {tab === "villas" && <Villas d={d} />}
      {tab === "reports" && <Reports d={d} now={now} />}
    </div>
  );
}

function Residents({ d }: { d: AdminData }) {
  const router = useRouter();
  const { busy, error, run } = useAction();
  const [q, setQ] = useState("");
  const [target, setTarget] = useState<AdminData["residents"][number] | null>(null);
  const list = d.residents.filter((r) => `${r.name} ${r.email} ${r.villa ?? ""}`.toLowerCase().includes(q.trim().toLowerCase()));
  const [link, setLink] = useState<{ name: string; url: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [erase, setErase] = useState<AdminData["residents"][number] | null>(null);
  const set = (userId: string, active: boolean) => run(() => setActiveAction({ userId, active }), () => { setTarget(null); router.refresh(); });
  return (
    <section className="space-y-3" aria-label="Residents">
      <Field label="Search by name, email or villa" value={q} onChange={(e) => setQ(e.target.value)} />
      <ErrorNote>{error}</ErrorNote>
      {list.length === 0 && <p className="card text-muted">No residents match that search.</p>}
      <ul className="space-y-2">
        {list.map((r) => (
          <li key={r.id} className="card flex items-center justify-between gap-3 py-3">
            <p className="min-w-0 break-words"><strong>{r.name}</strong> <span className="text-sm text-muted">{r.villa ? `Villa ${r.villa}` : "No villa"}{r.role === "admin" && ", admin"}</span><br /><span className="text-sm text-muted">{r.email}</span></p>
            <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
            {r.active && r.role !== "admin" && <button type="button" className="btn-quiet" disabled={busy} aria-label={`Password link for ${r.name}`} onClick={() => run(() => resetLinkAction(r.id), (path) => { setCopied(false); setLink({ name: r.name, url: `${window.location.origin}${path}` }); })}>Password link</button>}
            {!r.active && <button type="button" className="btn-danger" disabled={busy} aria-label={`Delete details of ${r.name}`} onClick={() => setErase(r)}>Delete details</button>}
            {r.active ? <button type="button" className="btn-danger shrink-0" disabled={busy} aria-label={`Deactivate ${r.name}`} onClick={() => setTarget(r)}>Deactivate</button> : <button type="button" className="btn-quiet shrink-0" disabled={busy} aria-label={`Reactivate ${r.name}`} onClick={() => set(r.id, true)}>Reactivate</button>}
            </div>
          </li>
        ))}
      </ul>
      {link && (
        <Dialog title={`Password link for ${link.name}`} onClose={() => setLink(null)}>
          <p>Send this only to {link.name}. Anyone with it can choose a new password for the account. It works once, for one hour.</p>
          <p className="rounded-xl bg-green-soft p-3 font-mono text-sm break-all" data-testid="reset-link">{link.url}</p>
          <button type="button" className="btn-main w-full" onClick={() => navigator.clipboard.writeText(link.url).then(() => setCopied(true), () => setCopied(false))}>{copied ? "Copied" : "Copy link"}</button>
          <button type="button" className="btn-quiet w-full" onClick={() => setLink(null)}>Close</button>
        </Dialog>
      )}
      {erase && (
        <Dialog title={`Delete ${erase.name}'s details?`} onClose={() => setErase(null)}>
          <p>Their name, email, mobile number, password and notifications will be deleted for good. Past bookings keep only the villa numbers.</p>
          <ErrorNote>{error}</ErrorNote>
          <button type="button" className="btn-danger w-full" disabled={busy} onClick={() => run(() => eraseUserAction(erase.id), () => { setErase(null); router.refresh(); })}>Delete for good</button>
          <button type="button" className="btn-quiet w-full" onClick={() => setErase(null)}>Cancel</button>
        </Dialog>
      )}
      {target && (
        <Dialog title={`Deactivate ${target.name}?`} onClose={() => setTarget(null)}>
          <p>They&apos;ll be logged out straight away. If no one else is registered at their villa, its offers and bookings will be cancelled and neighbours told.</p>
          <ErrorNote>{error}</ErrorNote>
          <button type="button" className="btn-danger w-full" disabled={busy} onClick={() => set(target.id, false)}>Deactivate</button>
          <button type="button" className="btn-quiet w-full" onClick={() => setTarget(null)}>Cancel</button>
        </Dialog>
      )}
    </section>
  );
}

function Signups({ d, now }: { d: AdminData; now: number }) {
  const router = useRouter();
  const { busy, error, run } = useAction();
  const decide = (userId: string, approve: boolean) => run(() => decideSignupAction({ userId, approve }), () => router.refresh());
  return (
    <section className="space-y-3" aria-label="Sign-ups">
      <p className="text-muted">Check that each person really lives at the villa before you approve them, for example by calling them. Declining deletes their details.</p>
      <ErrorNote>{error}</ErrorNote>
      {d.signups.length === 0 && <p className="card text-muted">No one is waiting for approval.</p>}
      <ul className="space-y-2">
        {d.signups.map((s) => (
          <li key={s.id} className="card space-y-3">
            <p className="break-words"><strong>{s.name}</strong>, villa {s.villa}<br /><span className="text-sm text-muted">{s.email}<br /><a className="link" href={`tel:${s.mobile}`}>{s.mobile}</a><br />Signed up {formatDay(s.createdAt, now)}, {formatTime(s.createdAt)}. {s.residents === 0 ? "No one else is registered at this villa." : `${s.residents} already registered at this villa.`}</span></p>
            <div className="flex gap-2">
              <button type="button" className="btn-main flex-1" disabled={busy} aria-label={`Approve ${s.name}`} onClick={() => decide(s.id, true)}>Approve</button>
              <button type="button" className="btn-quiet flex-1" disabled={busy} aria-label={`Decline ${s.name}`} onClick={() => decide(s.id, false)}>Decline</button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

type AdminVilla = AdminData["villas"][number];
type Draft = Pick<AdminVilla, "id" | "number" | "x" | "y" | "rotation" | "gate">;

function Villas({ d }: { d: AdminData }) {
  const router = useRouter();
  const map = useRef<MapHandle>(null);
  const { busy, error, run, setError } = useAction();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [said, setSaid] = useState("");
  const villas = useMemo(() => d.villas.map((v) => (draft?.id === v.id ? { ...v, ...draft } : v)), [d.villas, draft]);
  const draftId = draft?.id;
  const views = useMemo(() => new Map<number, VillaView>(villas.map((v) => [v.id, { bay1: "none", bay2: "none", label: `Villa ${v.number}, ${PHASE_NAMES[v.phase]}. Edit.`, need: 0, free: 0, dim: false, suitable: false, selected: draftId === v.id }])), [draftId, villas]);
  const original = draft && d.villas.find((v) => v.id === draft.id);
  const pick = (id: number) => {
    if (draft?.id === id) return;
    const v = d.villas.find((x) => x.id === id)!;
    setSaid(""); setError("");
    setDraft({ id, number: v.number, x: v.x, y: v.y, rotation: v.rotation, gate: v.gate });
    map.current?.showVilla(id);
  };
  const num = (key: "number" | "x" | "y" | "rotation", label: string, step: number) => (
    <Field label={label} type="number" step={step} value={Number.isNaN(draft![key]) ? "" : draft![key]} required onChange={(e) => setDraft({ ...draft!, [key]: e.target.valueAsNumber })} />
  );
  return (
    <section className="space-y-3" aria-label="Villas">
      <p className="text-muted">Choose a villa on the map, then drag it or change its details. If a number is already used, the two villas swap numbers.</p>
      <div aria-live="polite">{said && <p className="rounded-xl bg-green-soft px-3 py-2 font-medium text-green">{said}</p>}</div>
      <div className="grid gap-4 md:grid-cols-[1fr_19rem]">
        <div className="h-[55vh] overflow-hidden rounded-2xl border border-line md:h-[34rem]">
          <CommunityMap ref={map} villas={villas} views={views} myVillaId={null} start="caya" onSelect={pick} editing={draft ? { id: draft.id, onMove: (x, y) => setDraft((q) => q && { ...q, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 }) } : undefined} />
        </div>
        {draft && original ? (
          <form className="card space-y-3" onSubmit={(e) => { e.preventDefault(); void run(() => updateVillaAction(draft), () => { setSaid(`Villa ${draft.number} is saved.`); setDraft(null); router.refresh(); }); }}>
            <h2 className="font-bold">Villa {original.number} <span className="font-normal text-muted">({original.residents} registered)</span></h2>
            {num("number", "Villa number", 1)}
            <div className="grid grid-cols-2 gap-3">{num("x", "Across", 0.1)}{num("y", "Down", 0.1)}</div>
            {num("rotation", "Rotation (degrees)", 0.1)}
            <div>
              <label className="label" htmlFor="gate">Gate for guests</label>
              <select id="gate" className="field" value={draft.gate ?? ""} onChange={(e) => setDraft({ ...draft, gate: (e.target.value || null) as Draft["gate"] })}>
                <option value="">Closest by road: {GATES[original.suggestedGate].name}</option>
                <option value="caya">{GATES.caya.name}</option>
                <option value="caya2">{GATES.caya2.name}</option>
              </select>
            </div>
            <ErrorNote>{error}</ErrorNote>
            <button className="btn-main w-full" disabled={busy}>Save villa</button>
            <button type="button" className="btn-quiet w-full" onClick={() => setDraft(null)}>Cancel</button>
          </form>
        ) : (
          <form className="card space-y-3" onSubmit={(e) => { e.preventDefault(); const n = Number(new FormData(e.currentTarget).get("n")); const v = d.villas.find((x) => x.number === n); if (v) pick(v.id); else setError("There's no villa with that number."); }}>
            <Field label="Find a villa" name="n" inputMode="numeric" required />
            <ErrorNote>{error}</ErrorNote>
            <button className="btn-quiet w-full">Edit villa</button>
          </form>
        )}
      </div>
    </section>
  );
}

function Reports({ d, now }: { d: AdminData; now: number }) {
  const router = useRouter();
  const { busy, error, run } = useAction();
  if (d.reports.length === 0) return <p className="card text-muted">No problems have been reported.</p>;
  return (
    <section className="space-y-3" aria-label="Reports">
      <ErrorNote>{error}</ErrorNote>
      <ul className="space-y-3">
        {d.reports.map((r) => (
          <li key={r.id} className="card">
            <div className="flex items-start justify-between gap-3"><strong>{r.category}</strong><span className={`tag ${r.status === "open" ? "bg-clay-soft text-danger" : "bg-green-soft text-green"}`}>{r.status === "open" ? "Open" : "Resolved"}</span></div>
            <p className="text-sm text-muted">Reported by {r.reporter}, villa {r.reporterVilla}. Villa {r.hostVilla} parked at villa {r.ownerVilla}, {formatWindow(r.startAt, r.endAt, now)}.</p>
            <p className="my-2 whitespace-pre-wrap">{r.details}</p>
            <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); const note = String(new FormData(e.currentTarget).get("note") ?? ""); void run(() => resolveReportAction({ id: r.id, note, resolved: r.status === "open" }), () => router.refresh()); }}>
              <Field label="Admin note" name="note" defaultValue={r.adminNote} maxLength={500} />
              <button className="btn-quiet" disabled={busy}>{r.status === "open" ? "Mark as resolved" : "Open again"}</button>
            </form>
          </li>
        ))}
      </ul>
    </section>
  );
}
