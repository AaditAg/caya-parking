"use client";

import Link from "next/link";
import { useState } from "react";
import { askVillaAction, createPledgeAction, requestSpacesAction } from "@/server/actions";
import type { MapData, MapNeed, MapOffer, MapVilla } from "@/server/queries";
import type { WindowInput } from "@/server/parking";
import { freeThroughout } from "@/lib/capacity";
import { PHASE_NAMES, spacesLabel } from "@/lib/labels";
import { baysAt } from "@/lib/status";
import { formatWindow, HOUR, toDubaiInput } from "@/lib/time";
import { walkMinutes } from "@/lib/graph";
import { Driveway, Stepper } from "../Driveway";
import { IconWalk } from "../ui/icons";
import { ErrorNote, Field, useAction } from "../ui/forms";
import { quickWindows, toWindow, windowProblem, WindowPicker } from "../WindowPicker";
import { OfferForm } from "./OfferForm";

interface Props { data: MapData; villa: MapVilla; t: number; now: number; walk: number | null; startOffer: boolean; onDone: (message: string) => Promise<void>; onRoute: (villaId: number) => void }

export function VillaPanel(p: Props) {
  const { data, villa, t, now } = p;
  const mine = villa.id === data.myVillaId;
  const bays = baysAt(data, villa.id, t);
  const offers = data.offers.filter((o) => o.villaId === villa.id);
  const need = data.needs.find((n) => n.villaId === villa.id);
  const records = data.mine.filter((m) => m.villaId === villa.id);
  const booked = records.filter((m) => m.kind === "booked");
  const guestBooking = booked.find((m) => m.role === "host");
  const [offering, setOffering] = useState(p.startOffer);
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        {PHASE_NAMES[villa.phase]}
        {!mine && p.walk !== null && <span className="ml-2 inline-flex items-center gap-1"><IconWalk size={16} /> about {walkMinutes(p.walk)} min walk from your villa</span>}
      </p>
      {!(mine && offering) && <Driveway bays={bays} />}
      {records.length > 0 && (
        <ul className="space-y-2">
          {records.map((m) => (
            <li key={m.id} className={`rounded-xl p-3 text-sm ${m.kind === "pending" ? "bg-amber-soft" : mine ? "bg-[#f1e7f7]" : "bg-blue-soft"}`}>
              <strong>{m.kind === "pending" ? "Waiting for an answer" : mine ? "Booked by a neighbour" : "Booked"}:</strong> {spacesLabel(m.spaces)}, {formatWindow(m.startAt, m.endAt, now)}.{" "}
              {m.kind === "booked" ? <Link className="link" href={`/bookings/${m.id}`}>Open booking</Link> : <Link className="link" href="/parking">See in My Parking</Link>}
            </li>
          ))}
        </ul>
      )}
      {!mine && booked.length > 0 && <button type="button" className="btn-quiet w-full" onClick={() => p.onRoute(villa.id)}><IconWalk /> Show the walk</button>}
      {!mine && guestBooking && <Link className="btn-quiet w-full" href={`/bookings/${guestBooking.id}#guests`}>Share directions with guests</Link>}
      {mine ? (
        offering ? <OfferForm now={now} onDone={p.onDone} /> : (
          <>
            {offers.map((o) => <OfferSummary key={o.id} offer={o} now={now} />)}
            <button type="button" className="btn-main w-full" onClick={() => setOffering(true)}>{offers.length ? "Offer another time" : "Offer a space"}</button>
            <Link href="/parking" className="btn-quiet w-full">Manage my offers and requests</Link>
          </>
        )
      ) : (
        <>
          {need && <NeedCard need={need} now={now} onDone={p.onDone} canHelp={data.myVillaId !== null} />}
          {offers.length === 0 && !need && booked.length === 0 && (
            <p className="rounded-xl bg-sand p-3"><strong>Nothing offered.</strong> This villa isn&apos;t sharing a space at the moment.</p>
          )}
          {offers.map((o) => <OfferRequest key={o.id} offer={o} now={now} t={t} villa={villa} canAsk={data.myVillaId !== null} onDone={p.onDone} />)}
          {data.myVillaId !== null && (data.joined.includes(villa.id)
            ? <AskVilla villa={villa} now={now} other={offers.length > 0} onDone={p.onDone} />
            : <p className="text-sm text-muted">No one from this villa has joined yet, so you can&apos;t ask them here.</p>)}
        </>
      )}
    </div>
  );
}

const OfferSummary = ({ offer, now }: { offer: MapOffer; now: number }) => (
  <div className="rounded-xl border border-line p-3">
    <ul className="space-y-0.5">{offer.free.map((s) => <li key={s.startAt}><strong>{spacesLabel(s.spaces)} free</strong>, {formatWindow(s.startAt, s.endAt, now)}</li>)}</ul>
    {offer.note && <p className="mt-1 text-sm text-muted">“{offer.note}”</p>}
  </div>
);

function OfferRequest({ offer, now, t, villa, canAsk, onDone }: { offer: MapOffer; now: number; t: number; villa: MapVilla; canAsk: boolean; onDone: Props["onDone"] }) {
  const [open, setOpen] = useState(false);
  const segment = offer.free.find((s) => s.startAt <= t && t < s.endAt) ?? offer.free[0];
  const [window, setWindow] = useState<WindowInput>(() => {
    const start = Math.max(segment.startAt, now);
    return { start: start - now < 60_000 ? "now" : toDubaiInput(start), end: toDubaiInput(Math.min(segment.endAt, start + 48 * HOUR)) };
  });
  const [spaces, setSpaces] = useState(1);
  const [message, setMessage] = useState("");
  const { busy, error, run } = useAction();
  const invalid = windowProblem(window, now);
  const free = invalid ? 0 : freeThroughout(offer.free, toWindow(window, now));
  /** Not covered by the offer, so this becomes a private ask that the owner can still say yes to. */
  const outside = !invalid && free < spaces;
  return (
    <div className="space-y-3">
      <OfferSummary offer={offer} now={now} />
      {canAsk && !open && <button type="button" className="btn-main w-full" onClick={() => setOpen(true)}>Request a space</button>}
      {open && (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void run<unknown>(() => (outside ? askVillaAction({ villaId: villa.id, spaces, window, note: message }) : requestSpacesAction({ items: [{ offerId: offer.id, spaces }], window, message })), () => onDone(`Request sent to villa ${villa.number}. We'll let you know when they answer.`)); }}>
          <Stepper label="Spaces" value={spaces} max={2} onChange={setSpaces} />
          <WindowPicker value={window} now={now} onChange={setWindow} />
          {outside && <p className="rounded-xl bg-amber-soft px-3 py-2 text-sm">{free ? `Only ${spacesLabel(free)} free for all of that time.` : "That's not all free in this offer."} You can still ask, and villa {villa.number} can say yes or no.</p>}
          <Field label="Message (optional)" value={message} maxLength={200} placeholder="e.g. family dinner, two small cars" onChange={(e) => setMessage(e.target.value)} />
          <ErrorNote>{error}</ErrorNote>
          <button className="btn-main w-full" disabled={busy || !!invalid}>{busy ? "Sending…" : outside ? "Ask for this time" : "Send request"}</button>
        </form>
      )}
    </div>
  );
}

/** A private question to one villa, for when it hasn't offered the time you need. */
function AskVilla({ villa, now, other, onDone }: { villa: MapVilla; now: number; other: boolean; onDone: Props["onDone"] }) {
  const [open, setOpen] = useState(false);
  const [window, setWindow] = useState<WindowInput>(() => quickWindows(now)[0].value);
  const [spaces, setSpaces] = useState(1);
  const [note, setNote] = useState("");
  const { busy, error, run } = useAction();
  if (!open) return <button type="button" className={`${other ? "btn-quiet" : "btn-main"} w-full`} onClick={() => setOpen(true)}>{other ? "Ask about another time" : "Ask this villa"}</button>;
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void run(() => askVillaAction({ villaId: villa.id, spaces, window, note }), () => onDone(`We've asked villa ${villa.number}. We'll let you know when they answer.`)); }}>
      <p className="text-sm text-muted">Only villa {villa.number} will see this. If they say yes, it&apos;s booked.</p>
      <Stepper label="Spaces" value={spaces} max={2} onChange={setSpaces} />
      <WindowPicker value={window} now={now} onChange={setWindow} />
      <Field label="Message (optional)" value={note} maxLength={200} placeholder="e.g. are you away this evening?" onChange={(e) => setNote(e.target.value)} />
      <ErrorNote>{error}</ErrorNote>
      <button className="btn-main w-full" disabled={busy || !!windowProblem(window, now)}>{busy ? "Sending…" : `Ask villa ${villa.number}`}</button>
    </form>
  );
}

export function Progress({ filled, total }: { filled: number; total: number }) {
  return (
    <div>
      <div className="mb-1 text-sm font-semibold">{filled} of {total} spaces filled</div>
      <div role="progressbar" aria-label="Spaces filled" aria-valuemin={0} aria-valuemax={total} aria-valuenow={filled} className="h-3 overflow-hidden rounded-full bg-[#e4dac4]">
        <div className="h-full rounded-full bg-green transition-[width] duration-500" style={{ width: `${(filled / total) * 100}%` }} />
      </div>
    </div>
  );
}

function NeedCard({ need, now, onDone, canHelp }: { need: MapNeed; now: number; onDone: Props["onDone"]; canHelp: boolean }) {
  const [spaces, setSpaces] = useState(1);
  const { busy, error, run } = useAction();
  const left = need.spaces - need.filled;
  return (
    <div className="space-y-3 rounded-2xl bg-clay-soft p-4">
      <p><strong>This villa needs {spacesLabel(left)}</strong><br />{formatWindow(need.startAt, need.endAt, now)}</p>
      {need.note && <p className="text-sm">“{need.note}”</p>}
      <Progress filled={need.filled} total={need.spaces} />
      {need.pledged ? <p className="font-semibold">You&apos;ve pledged to help. Thank you!</p> : canHelp && (
        <>
          <Stepper label="Spaces I can lend" value={Math.min(spaces, left)} max={Math.min(2, left)} onChange={setSpaces} />
          <ErrorNote>{error}</ErrorNote>
          <button type="button" className="btn-main w-full" disabled={busy} onClick={() => run(() => createPledgeAction({ needId: need.id, spaces: Math.min(spaces, left) }), () => onDone("Thank you! We've told your neighbour you can help."))}>{busy ? "Sending…" : "I can help"}</button>
        </>
      )}
    </div>
  );
}
