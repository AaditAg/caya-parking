"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { cancelBookingAction, guestLinkAction, reportProblemAction, setPlatesAction } from "@/server/actions";
import type { BookingDetail } from "@/server/queries";
import { PHASE_NAMES, REPORT_CATEGORIES, spacesLabel, type ReportCategory } from "@/lib/labels";
import { formatWindow } from "@/lib/time";
import { IconChat, IconPhone, IconWalk } from "./ui/icons";
import { Dialog, ErrorNote, Field, useAction } from "./ui/forms";

export function BookingView({ b, now, walk, gateName }: { b: BookingDetail; now: number; walk: number; gateName: string }) {
  const router = useRouter();
  const [dialog, setDialog] = useState<"cancel" | "report" | null>(null);
  const [said, setSaid] = useState("");
  const other = b.role === "owner" ? b.host : b.owner;
  const live = b.status === "confirmed" && !b.ended;
  const number = b.contact?.mobile.replace(/\D/g, "");
  const done = (message: string) => { setDialog(null); setSaid(message); router.refresh(); };
  return (
    <div className="space-y-4">
      <div>
        <Link href="/parking" className="link inline-flex min-h-11 items-center text-sm">Back to My Parking</Link>
        <h1 className="text-2xl font-bold">{b.role === "owner" ? `Villa ${other.number}'s guests park at yours` : `Your guests park at villa ${other.number}`}</h1>
        <p className="mt-1 text-lg">{spacesLabel(b.spaces)}, {formatWindow(b.startAt, b.endAt, now)}</p>
      </div>
      <div aria-live="polite">{said && <p className="rounded-xl bg-green-soft px-3 py-2 font-medium text-green">{said}</p>}</div>
      {b.status === "cancelled" && <p className="rounded-xl bg-clay-soft p-3"><strong>Cancelled by {b.cancelledByMe ? "your villa" : `villa ${other.number}`}.</strong> {b.cancelReason && `Reason: ${b.cancelReason}`}</p>}
      {b.contact && (
        <section className="card" aria-label="Contact details">
          <p className="text-sm text-muted">Villa {other.number}, {PHASE_NAMES[other.phase]}</p>
          <p className="text-lg font-bold" data-testid="contact-name">{b.contact.name}</p>
          <p data-testid="contact-mobile">{b.contact.mobile}</p>
          <div className="mt-3 flex gap-2">
            <a className="btn-main flex-1" href={`tel:${b.contact.mobile}`}><IconPhone /> Call</a>
            <a className="btn-quiet flex-1" href={`https://wa.me/${number}`} target="_blank" rel="noreferrer"><IconChat /> WhatsApp</a>
          </div>
        </section>
      )}
      {b.status === "confirmed" && (
        <section className="card space-y-3" aria-label="Getting there">
          <h2 className="font-bold">Getting there</h2>
          <p>Villa {b.owner.number} is in <strong>{PHASE_NAMES[b.owner.phase]}</strong>. Guests should use the <strong>{gateName}</strong>.</p>
          {b.note && <p>Owner&apos;s note: “{b.note}”</p>}
          <p className="flex items-center gap-1.5 text-muted"><IconWalk /> About {walk} min walk between your villas (estimate)</p>
          <Link className="btn-quiet w-full" href={`/map?booking=${b.id}`}>Show the walk on the map</Link>
        </section>
      )}
      {b.role === "host" && live && <GuestLink b={b} now={now} />}
      {b.role === "owner" && live && <p className="text-sm text-muted">Villa {other.number} can send guests a link with directions. It shows your villa number, your note and the booking times, but not your name or mobile number.</p>}
      {b.role === "host" && live && <Plates key={b.plates.join()} b={b} onDone={() => done("Number plates saved.")} />}
      {b.role === "owner" && b.plates.length > 0 && <section className="card" aria-label="Guest cars"><h2 className="font-bold">Guest cars</h2><ul className="mt-1">{b.plates.map((p) => <li key={p} className="font-mono text-lg">{p}</li>)}</ul></section>}
      {b.role === "host" && live && <p className="text-sm text-muted">You&apos;re responsible for your guests&apos; cars. Please make sure they leave on time.</p>}
      <div className="flex flex-wrap gap-2">
        {live && <button type="button" className="btn-danger flex-1" onClick={() => setDialog("cancel")}>Cancel booking</button>}
        <button type="button" className="btn-quiet flex-1" onClick={() => setDialog("report")}>Report a problem</button>
      </div>
      {dialog === "cancel" && <CancelDialog b={b} villa={other.number} onClose={() => setDialog(null)} onDone={() => done("The booking is cancelled and your neighbour has been told.")} />}
      {dialog === "report" && <ReportDialog id={b.id} onClose={() => setDialog(null)} onDone={() => done("Thank you. An admin will take a look.")} />}
    </div>
  );
}

function GuestLink({ b, now }: { b: BookingDetail; now: number }) {
  const router = useRouter();
  const { busy, error, run, setError } = useAction();
  const [copied, setCopied] = useState(false);
  const set = (on: boolean) => { setCopied(false); void run(() => guestLinkAction({ bookingId: b.id, on }), () => router.refresh()); };
  const url = () => `${window.location.origin}/guest/${b.guestToken}`;
  const message = () => `Parking for your visit: villa ${b.owner.number}, ${formatWindow(b.startAt, b.endAt, now)}. Here's where to park and how to walk to us at villa ${b.host.number}:`;
  const copy = () => navigator.clipboard.writeText(url()).then(() => setCopied(true), () => setError("We couldn't copy the link. Open it and copy the address instead."));
  const share = () => {
    if (!navigator.share) return void copy();
    // Closing the share sheet without choosing anything is not a problem.
    navigator.share({ title: "Parking for your visit", text: message(), url: url() }).catch((e: Error) => { if (e.name !== "AbortError") void copy(); });
  };
  return (
    <section id="guests" className="card scroll-mt-20 space-y-3" aria-label="Share with guests">
      <h2 className="font-bold">Share with your guests</h2>
      <p>Send a link that shows where to park and the walk to your villa. Guests don&apos;t need an account.</p>
      {b.guestToken ? (
        <>
          <div className="flex gap-2">
            <button type="button" className="btn-main flex-1" onClick={share}>{copied ? "Link copied" : "Share link"}</button>
            <button type="button" className="btn-quiet flex-1" onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(`${message()} ${url()}`)}`, "_blank", "noreferrer")}><IconChat /> WhatsApp</button>
          </div>
          <div className="flex flex-wrap justify-between gap-x-4">
            <a className="link inline-flex min-h-11 items-center" href={`/guest/${b.guestToken}`} target="_blank" rel="noreferrer">See what guests see</a>
            <button type="button" className="link min-h-11" disabled={busy} onClick={() => set(false)}>Turn off link</button>
          </div>
        </>
      ) : <button type="button" className="btn-main w-full" disabled={busy} onClick={() => set(true)}>{busy ? "Creating…" : "Create guest link"}</button>}
      <ErrorNote>{error}</ErrorNote>
      <p className="text-sm text-muted">Anyone with the link can see a map with villa numbers, the booking times and the owner&apos;s note, but no names or mobile numbers. It stops working 3 hours after the booking ends, or straight away if the booking is cancelled.</p>
    </section>
  );
}

function Plates({ b, onDone }: { b: BookingDetail; onDone: () => void }) {
  const { busy, error, run } = useAction();
  const save = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const plates = new FormData(e.currentTarget).getAll("plate").map((p) => String(p).trim()).filter(Boolean);
    void run(() => setPlatesAction({ bookingId: b.id, plates }), onDone);
  };
  return (
    <form className="card space-y-3" onSubmit={save}>
      <h2 className="font-bold">Guest number plates (optional)</h2>
      {Array.from({ length: b.spaces }, (_, i) => <Field key={i} name="plate" label={`Car ${i + 1}`} defaultValue={b.plates[i] ?? ""} maxLength={15} placeholder="e.g. Dubai A 12345" autoCapitalize="characters" autoComplete="off" />)}
      <p className="text-sm text-muted">Only villa {b.owner.number} can see these. They&apos;re deleted 7 days after the booking ends.</p>
      <ErrorNote>{error}</ErrorNote>
      <button className="btn-quiet w-full" disabled={busy}>{busy ? "Saving…" : "Save plates"}</button>
    </form>
  );
}

function CancelDialog({ b, villa, onClose, onDone }: { b: BookingDetail; villa: number; onClose: () => void; onDone: () => void }) {
  const { busy, error, run } = useAction();
  const [reason, setReason] = useState("");
  return (
    <Dialog title="Cancel this booking?" onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void run(() => cancelBookingAction({ id: b.id, reason }), onDone); }}>
        <Field label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} required minLength={3} maxLength={200} hint={`Villa ${villa} will see this.`} />
        <ErrorNote>{error}</ErrorNote>
        <button className="btn-danger w-full" disabled={busy}>{busy ? "Cancelling…" : "Cancel booking"}</button>
        <button type="button" className="btn-quiet w-full" onClick={onClose}>Keep booking</button>
      </form>
    </Dialog>
  );
}

function ReportDialog({ id, onClose, onDone }: { id: string; onClose: () => void; onDone: () => void }) {
  const { busy, error, run } = useAction();
  const [category, setCategory] = useState<ReportCategory>(REPORT_CATEGORIES[0]);
  const [details, setDetails] = useState("");
  return (
    <Dialog title="Report a problem" onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void run(() => reportProblemAction({ bookingId: id, category, details }), onDone); }}>
        <div><label className="label" htmlFor="report-category">What happened?</label><select id="report-category" className="field" value={category} onChange={(e) => setCategory(e.target.value as ReportCategory)}>{REPORT_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></div>
        <div><label className="label" htmlFor="report-details">Tell us more</label><textarea id="report-details" className="field" rows={4} value={details} onChange={(e) => setDetails(e.target.value)} required minLength={5} maxLength={1000} /></div>
        <p className="text-sm text-muted">Only community admins can see this.</p>
        <ErrorNote>{error}</ErrorNote>
        <button className="btn-main w-full" disabled={busy}>{busy ? "Sending…" : "Send report"}</button>
        <button type="button" className="btn-quiet w-full" onClick={onClose}>Close</button>
      </form>
    </Dialog>
  );
}
