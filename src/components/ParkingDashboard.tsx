"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { answerAskAction, cancelRequestAction, closeNeedAction, decidePledgeAction, decideRequestAction, withdrawOfferAction, withdrawPledgeAction, type Result } from "@/server/actions";
import type { Dashboard } from "@/server/queries";
import { spacesLabel } from "@/lib/labels";
import { formatWindow, toDubaiInput } from "@/lib/time";
import { OfferForm, type OfferDraft } from "./home/OfferForm";
import { Progress } from "./home/VillaPanel";
import { Dialog, ErrorNote, useAction } from "./ui/forms";

const STATUS: Record<string, [string, string]> = {
  pending: ["Waiting", "bg-amber-soft text-[#5c4100]"], approved: ["Approved", "bg-blue-soft text-[#1b4a8f]"], accepted: ["Accepted", "bg-blue-soft text-[#1b4a8f]"], confirmed: ["Confirmed", "bg-blue-soft text-[#1b4a8f]"],
  declined: ["Declined", "bg-sand text-muted"], cancelled: ["Cancelled", "bg-clay-soft text-danger"], expired: ["Expired", "bg-sand text-muted"], withdrawn: ["Withdrawn", "bg-sand text-muted"], active: ["Showing on the map", "bg-green-soft text-green"], ended: ["Finished", "bg-sand text-muted"],
};
const Tag = ({ status }: { status: string }) => <span className={`tag shrink-0 ${STATUS[status][1]}`}>{STATUS[status][0]}</span>;

const Section = ({ title, empty, children }: { title: string; empty: ReactNode; children: ReactNode[] }) => (
  <section aria-label={title}>
    <h2 className="mb-2 text-lg font-bold">{title}</h2>
    {children.length ? <ul className="space-y-2">{children}</ul> : <p className="card text-muted">{empty}</p>}
  </section>
);

export function ParkingDashboard({ d, now, villa }: { d: Dashboard; now: number; villa: number }) {
  const router = useRouter();
  const { busy, error, run } = useAction();
  const [said, setSaid] = useState("");
  const [editing, setEditing] = useState<OfferDraft | null>(null);
  const [withdrawing, setWithdrawing] = useState<{ id: string; warning: string } | null>(null);
  const act = <T,>(work: () => Promise<Result<T>>, message: string, onError?: (code: string, m: string) => boolean) => run(work, () => { setSaid(message); setWithdrawing(null); router.refresh(); }, onError);
  const when = (x: { startAt: number; endAt: number }) => formatWindow(x.startAt, x.endAt, now);
  const pledged = d.needs.flatMap((n) => n.pledges.map((p) => ({ ...p, need: n })));
  const upcoming = d.bookings.filter((b) => b.status === "confirmed" && b.endAt > now);
  const history = [
    ...d.bookings.filter((b) => !upcoming.includes(b)).map((b) => ({ key: b.id, endAt: b.endAt, status: b.status === "confirmed" ? "ended" : b.status, text: `${b.role === "owner" ? "Lent" : "Borrowed"} ${spacesLabel(b.spaces)} ${b.role === "owner" ? "to" : "from"} villa ${b.villa}`, x: b, href: `/bookings/${b.id}` })),
    ...d.requests.filter((r) => ["declined", "expired"].includes(r.status)).map((r) => ({ key: r.id, endAt: r.endAt, status: r.status as string, text: `Asked villa ${r.villa} for ${spacesLabel(r.spaces)}`, x: r, href: "" })),
    ...d.pledges.filter((p) => ["declined", "expired"].includes(p.status)).map((p) => ({ key: p.id, endAt: p.endAt, status: p.status as string, text: `Offered villa ${p.villa} ${spacesLabel(p.spaces)}`, x: p, href: "" })),
    ...d.offers.filter((o) => o.status === "withdrawn" || o.endAt <= now).map((o) => ({ key: o.id, endAt: o.endAt, status: o.status === "withdrawn" ? "withdrawn" : "ended", text: `Offered ${spacesLabel(o.spaces)}`, x: o, href: "" })),
    ...d.needs.filter((n) => !n.open && n.endAt <= now).map((n) => ({ key: n.id, endAt: n.endAt, status: "ended", text: `Needed ${spacesLabel(n.spaces)}, ${n.filled} filled`, x: n, href: "" })),
  ].sort((a, b) => b.endAt - a.endAt);

  const withdraw = (id: string, confirm: boolean) => act(() => withdrawOfferAction({ id, confirm }), "Your offer has been withdrawn.", (code, message) => {
    if (code !== "CONFIRM") return false;
    setWithdrawing({ id, warning: message });
    return true;
  });

  return (
    <div className="space-y-7">
      <div>
        <h1 className="text-2xl font-bold">My Parking</h1>
        <p className="text-muted">Villa {villa}</p>
      </div>
      <div aria-live="polite">{said && <p className="rounded-xl bg-green-soft px-3 py-2 font-medium text-green">{said}</p>}</div>
      <ErrorNote>{error}</ErrorNote>

      {(d.incoming.length > 0 || pledged.length > 0) && (
        <Section title="Waiting for your answer" empty="">
          {[
            ...d.incoming.map((r) => (
              <li key={r.id} className="card border-l-4 border-l-[#f2b43c]">
                <p><strong>{r.ask ? `Villa ${r.villa} is asking to borrow ${spacesLabel(r.spaces)}` : `Villa ${r.villa} would like ${spacesLabel(r.spaces)}`}</strong><br />{when(r)}</p>
                {r.ask && <p className="mt-1 text-sm">They asked only your villa. You don&apos;t need to have offered a space.</p>}
                {r.message && <p className="mt-1 text-sm text-muted">“{r.message}”</p>}
                <div className="mt-3 flex gap-2">
                  <button type="button" className="btn-main flex-1" disabled={busy} aria-label={`Approve villa ${r.villa}`} onClick={() => act<unknown>(() => (r.ask ? answerAskAction({ id: r.id, accept: true }) : decideRequestAction({ id: r.id, approve: true })), `Booked with villa ${r.villa}. You can now see each other's contact details.`)}>Approve</button>
                  <button type="button" className="btn-quiet flex-1" disabled={busy} aria-label={`Decline villa ${r.villa}`} onClick={() => act<unknown>(() => (r.ask ? answerAskAction({ id: r.id, accept: false }) : decideRequestAction({ id: r.id, approve: false })), `We've let villa ${r.villa} know.`)}>Decline</button>
                </div>
              </li>
            )),
            ...pledged.map((p) => {
              const over = p.need.filled + p.spaces > p.need.spaces;
              return (
                <li key={p.id} className="card border-l-4 border-l-[#f2b43c]">
                  <p><strong>Villa {p.villa} can lend you {spacesLabel(p.spaces)}</strong><br />{when(p.need)}</p>
                  {over && <p className="mt-1 text-sm">This is more than you still need.</p>}
                  <div className="mt-3 flex gap-2">
                    <button type="button" className="btn-main flex-1" disabled={busy || over} aria-label={`Accept villa ${p.villa}`} onClick={() => act(() => decidePledgeAction({ id: p.id, accept: true }), `Booked with villa ${p.villa}. You can now see each other's contact details.`)}>Accept</button>
                    <button type="button" className="btn-quiet flex-1" disabled={busy} aria-label={`Decline villa ${p.villa}`} onClick={() => act(() => decidePledgeAction({ id: p.id, accept: false }), `We've let villa ${p.villa} know.`)}>No thanks</button>
                  </div>
                </li>
              );
            }),
          ]}
        </Section>
      )}

      <Section title="Upcoming bookings" empty="No bookings yet. They'll appear here once a request or pledge is accepted.">
        {upcoming.map((b) => (
          <li key={b.id}>
            <Link href={`/bookings/${b.id}`} className="card flex items-center justify-between gap-3 border-l-4 border-l-[#2563b8] hover:bg-sand">
              <span><strong>{b.role === "owner" ? `Villa ${b.villa}'s guests park at yours` : `Your guests park at villa ${b.villa}`}</strong><br />{spacesLabel(b.spaces)}, {when(b)}</span>
              <span className="link shrink-0 text-sm">Details</span>
            </Link>
          </li>
        ))}
      </Section>

      <Section title="My offers" empty={<>You&apos;re not offering any spaces. <Link className="link" href="/map">Offer one on the map</Link></>}>
        {d.offers.filter((o) => o.status === "active" && o.endAt > now).map((o) => (
          <li key={o.id} className="card">
            <div className="flex items-start justify-between gap-3">
              <p><strong>{spacesLabel(o.spaces)}</strong><br />{when(o)}</p><Tag status="active" />
            </div>
            {o.note && <p className="mt-1 text-sm text-muted">“{o.note}”</p>}
            {o.booked > 0 && <p className="mt-1 text-sm font-semibold">{o.booked} booking{o.booked === 1 ? "" : "s"} confirmed</p>}
            <div className="mt-3 flex gap-2">
              <button type="button" className="btn-quiet flex-1" onClick={() => setEditing({ id: o.id, spaces: o.spaces, note: o.note, started: o.startAt <= now, window: { start: toDubaiInput(o.startAt), end: toDubaiInput(o.endAt) } })}>Edit</button>
              <button type="button" className="btn-danger flex-1" disabled={busy} onClick={() => withdraw(o.id, false)}>Withdraw</button>
            </div>
          </li>
        ))}
      </Section>

      <Section title="My requests" empty="You haven't got any requests waiting for an answer.">
        {[
          ...d.requests.filter((r) => r.status === "pending").map((r) => (
            <li key={r.id} className="card">
              <div className="flex items-start justify-between gap-3"><p><strong>{spacesLabel(r.spaces)} from villa {r.villa}</strong><br />{when(r)}</p><Tag status="pending" /></div>
              <button type="button" className="btn-quiet mt-3" disabled={busy} onClick={() => act<unknown>(() => (r.ask ? closeNeedAction(r.id) : cancelRequestAction(r.id)), "Your request has been taken back.")}>Take back request</button>
            </li>
          )),
          ...d.pledges.filter((p) => p.status === "pending").map((p) => (
            <li key={p.id} className="card">
              <div className="flex items-start justify-between gap-3"><p><strong>You offered villa {p.villa} {spacesLabel(p.spaces)}</strong><br />{when(p)}</p><Tag status="pending" /></div>
              <button type="button" className="btn-quiet mt-3" disabled={busy} onClick={() => act(() => withdrawPledgeAction(p.id), "Your pledge has been taken back.")}>Take back pledge</button>
            </li>
          )),
        ]}
      </Section>

      <Section title="My needs" empty="You haven't posted that you need parking.">
        {d.needs.filter((n) => n.endAt > now && (n.status === "open" || n.filled > 0)).map((n) => (
          <li key={n.id} className="card space-y-3">
            <p><strong>I need {spacesLabel(n.spaces)}</strong><br />{when(n)}</p>
            <Progress filled={n.filled} total={n.spaces} />
            {n.open && n.filled < n.spaces ? <button type="button" className="btn-quiet" disabled={busy} onClick={() => act(() => closeNeedAction(n.id), "Your post is closed. Confirmed bookings are still in place.")}>Stop looking</button> : <p className="text-sm text-muted">{n.filled === n.spaces ? "All spaces are filled." : "This post is closed."}</p>}
          </li>
        ))}
      </Section>

      <Section title="History" empty="Finished bookings and past requests will appear here.">
        {history.slice(0, 40).map((h) => (
          <li key={h.key} className="card flex items-start justify-between gap-3 py-3">
            <p className="min-w-0 text-[15px]">{h.href ? <Link className="link" href={h.href}>{h.text}</Link> : h.text}<br /><span className="text-sm text-muted">{when(h.x)}</span></p><Tag status={h.status} />
          </li>
        ))}
      </Section>

      {editing && (
        <Dialog title="Edit your offer" onClose={() => setEditing(null)}>
          <OfferForm now={now} edit={editing} onDone={(m) => { setEditing(null); setSaid(m); router.refresh(); }} />
          <button type="button" className="btn-quiet w-full" onClick={() => setEditing(null)}>Keep it as it was</button>
        </Dialog>
      )}
      {withdrawing && (
        <Dialog title="Withdraw this offer?" onClose={() => setWithdrawing(null)}>
          <p>{withdrawing.warning}</p>
          <ErrorNote>{error}</ErrorNote>
          <button type="button" className="btn-danger w-full" disabled={busy} onClick={() => withdraw(withdrawing.id, true)}>Withdraw and cancel bookings</button>
          <button type="button" className="btn-quiet w-full" onClick={() => setWithdrawing(null)}>Keep my offer</button>
        </Dialog>
      )}
    </div>
  );
}
