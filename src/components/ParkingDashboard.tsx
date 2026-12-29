"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ButtonHTMLAttributes, type ReactNode } from "react";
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

/** Left out entirely when there is nothing in it, so the page only shows what matters now. */
const Section = ({ title, children }: { title: string; children: ReactNode[] }) => children.length > 0 && (
  <section aria-label={title}>
    <h2 className="mb-2 text-lg font-bold">{title}</h2>
    <ul className="space-y-2">{children}</ul>
  </section>
);

/** One line of text with its time, and a small action beside it. */
const Row = ({ title, when, action, children }: { title: ReactNode; when: string; action?: ReactNode; children?: ReactNode }) => (
  <li className="card py-3">
    <div className="flex items-center justify-between gap-3"><p className="min-w-0"><strong>{title}</strong><br /><span className="text-sm text-muted">{when}</span></p>{action}</div>
    {children}
  </li>
);
const SmallAction = (props: ButtonHTMLAttributes<HTMLButtonElement>) => <button type="button" className="link min-h-11 shrink-0 px-1 text-sm" {...props} />;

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

  const offers = d.offers.filter((o) => o.status === "active" && o.endAt > now);
  const posts = d.needs.filter((n) => n.open && n.filled < n.spaces && n.endAt > now);
  const asked = d.requests.filter((r) => r.status === "pending");
  const promised = d.pledges.filter((p) => p.status === "pending");
  const answers = d.incoming.length + pledged.length;
  const quiet = !answers && !upcoming.length && !offers.length && !posts.length && !asked.length && !promised.length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">My Parking</h1>
        <p className="text-muted">Villa {villa}</p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Link href="/map?open=find" className="btn-main">I need parking</Link>
        <Link href="/map?open=offer" className="btn-quiet">I have a space</Link>
      </div>
      <div aria-live="polite">{said && <p className="rounded-xl bg-green-soft px-3 py-2 font-medium text-green">{said}</p>}</div>
      <ErrorNote>{error}</ErrorNote>
      {quiet && <p className="card text-muted">Nothing going on right now. Your bookings, requests and offers will show up here.</p>}

      <Section title={`Needs your answer (${answers})`}>
          {[
            ...d.incoming.map((r) => (
              <li key={r.id} className="card border-l-4 border-l-[#f2b43c]">
                <p><strong>{r.ask ? `Villa ${r.villa} is asking to borrow ${spacesLabel(r.spaces)}` : `Villa ${r.villa} would like ${spacesLabel(r.spaces)}`}</strong><br />{when(r)}</p>
                {r.stretches ? <p className="mt-1 text-sm">This is outside the time you offered. If you approve, your offer becomes {when(r.stretches)}.</p> : r.ask && <p className="mt-1 text-sm">They asked only your villa. You don&apos;t need to have offered a space.</p>}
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

      <Section title="Coming up">
        {upcoming.map((b) => (
          <li key={b.id}>
            <Link href={`/bookings/${b.id}`} className="card flex items-center justify-between gap-3 border-l-4 border-l-[#2563b8] py-3 hover:bg-sand">
              <span><strong>{b.role === "owner" ? `Villa ${b.villa}'s guests park at yours` : `Your guests park at villa ${b.villa}`}</strong><br /><span className="text-sm text-muted">{spacesLabel(b.spaces)}, {when(b)}</span></span>
              <span className="link shrink-0 text-sm">Details</span>
            </Link>
          </li>
        ))}
      </Section>

      <Section title="Waiting for neighbours">
        {[
          ...asked.map((r) => (
            <Row key={r.id} title={`Asked villa ${r.villa} for ${spacesLabel(r.spaces)}`} when={when(r)}
              action={<SmallAction disabled={busy} aria-label={`Take back request to villa ${r.villa}`} onClick={() => act<unknown>(() => (r.ask ? closeNeedAction(r.id) : cancelRequestAction(r.id)), "Your request has been taken back.")}>Take back</SmallAction>} />
          )),
          ...promised.map((p) => (
            <Row key={p.id} title={`Offered villa ${p.villa} ${spacesLabel(p.spaces)}`} when={when(p)}
              action={<SmallAction disabled={busy} aria-label={`Take back offer to villa ${p.villa}`} onClick={() => act(() => withdrawPledgeAction(p.id), "Your offer has been taken back.")}>Take back</SmallAction>} />
          )),
          ...posts.map((n) => (
            <Row key={n.id} title={`Asked everyone for ${spacesLabel(n.spaces)}`} when={when(n)}
              action={<SmallAction disabled={busy} onClick={() => act(() => closeNeedAction(n.id), "Your post is closed. Confirmed bookings are still in place.")}>Stop looking</SmallAction>}>
              <div className="mt-2"><Progress filled={n.filled} total={n.spaces} /></div>
            </Row>
          )),
        ]}
      </Section>

      <Section title="Spaces I'm sharing">
        {offers.map((o) => (
          <Row key={o.id} title={spacesLabel(o.spaces)} when={when(o)}
            action={<span className="flex shrink-0 gap-2">
              <SmallAction onClick={() => setEditing({ id: o.id, spaces: o.spaces, note: o.note, started: o.startAt <= now, window: { start: toDubaiInput(o.startAt), end: toDubaiInput(o.endAt) } })}>Edit</SmallAction>
              <SmallAction disabled={busy} onClick={() => withdraw(o.id, false)}>Withdraw</SmallAction>
            </span>}>
            {(o.note || o.booked > 0) && <p className="mt-1 text-sm">{o.booked > 0 && <strong>{o.booked} booking{o.booked === 1 ? "" : "s"}. </strong>}{o.note && <span className="text-muted">“{o.note}”</span>}</p>}
          </Row>
        ))}
      </Section>

      {history.length > 0 && (
        <details className="card py-1">
          <summary className="flex min-h-11 cursor-pointer items-center font-bold">History ({Math.min(history.length, 40)})</summary>
          <ul className="divide-y divide-line">
            {history.slice(0, 40).map((h) => (
              <li key={h.key} className="flex items-start justify-between gap-3 py-3">
                <p className="min-w-0 text-[15px]">{h.href ? <Link className="link" href={h.href}>{h.text}</Link> : h.text}<br /><span className="text-sm text-muted">{when(h.x)}</span></p><Tag status={h.status} />
              </li>
            ))}
          </ul>
        </details>
      )}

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
