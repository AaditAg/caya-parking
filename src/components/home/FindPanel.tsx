"use client";

import { useState } from "react";
import { createNeedAction, requestSpacesAction } from "@/server/actions";
import type { WindowInput } from "@/server/parking";
import { PHASE_NAMES, spacesLabel } from "@/lib/labels";
import type { Match } from "@/lib/status";
import { walkMinutes } from "@/lib/graph";
import { ErrorNote, Field, useAction } from "../ui/forms";
import { Stepper } from "../Driveway";
import { windowProblem, WindowPicker } from "../WindowPicker";

export interface FindState { step: "ask" | "choose"; spaces: number; window: WindowInput; chosen: number[] }
export type RankedMatch = Match & { walk: number; asked: boolean };

/** Works out how many spaces to ask each chosen villa for, nearest choice first. */
export function allocate(find: FindState, matches: RankedMatch[]) {
  let left = find.spaces;
  return find.chosen.flatMap((id) => {
    const m = matches.find((x) => x.villa.id === id);
    const spaces = m ? Math.min(m.free, left) : 0;
    left -= spaces;
    return m && spaces > 0 ? [{ match: m, spaces }] : [];
  });
}

export function FindPanel({ find, matches, now, onChange, onToggle, onDone }: { find: FindState; matches: RankedMatch[]; now: number; onChange: (f: FindState) => void; onToggle: (id: number) => void; onDone: (message: string) => Promise<void> }) {
  const [message, setMessage] = useState("");
  const { busy, error, run } = useAction();
  const problem = windowProblem(find.window, now);
  if (find.step === "ask") {
    return (
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (!problem) onChange({ ...find, step: "choose", chosen: [] }); }}>
        <Stepper label="How many spaces?" value={find.spaces} max={20} onChange={(spaces) => onChange({ ...find, spaces })} />
        <WindowPicker value={find.window} now={now} onChange={(window) => onChange({ ...find, window })} />
        <button className="btn-main w-full" disabled={!!problem}>Show me what&apos;s free</button>
      </form>
    );
  }
  const plan = allocate(find, matches);
  const asking = plan.reduce((n, p) => n + p.spaces, 0);
  const post = () => run(() => createNeedAction({ spaces: find.spaces, window: find.window, note: message }), () => onDone("Posted. Your neighbours have been told, and we'll let you know when someone can help."));
  const send = () => run(() => requestSpacesAction({ items: plan.map((p) => ({ offerId: p.match.offer.id, spaces: p.spaces })), window: find.window, message }), () => onDone(`${plan.length === 1 ? "Request" : `${plan.length} requests`} sent. We'll let you know as neighbours answer.`));
  return (
    <div className="space-y-4">
      <button type="button" className="link min-h-11 text-sm" onClick={() => onChange({ ...find, step: "ask" })}>Change time or number of spaces</button>
      {matches.length === 0 ? (
        <p className="rounded-xl bg-sand p-3"><strong>No one is sharing for all of that time yet.</strong> Post what you need below, and your neighbours will be asked to help.</p>
      ) : (
        <>
          <p className="font-semibold" aria-live="polite">{asking} of {find.spaces} chosen <span className="font-normal text-muted">· nearest first</span></p>
          <ul className="space-y-2">
            {matches.map((m) => {
              const on = find.chosen.includes(m.villa.id);
              return (
                <li key={m.villa.id}>
                  <label className={`flex min-h-14 items-center gap-3 rounded-xl border p-3 ${on ? "border-green bg-green-soft" : "border-line"} ${m.asked ? "opacity-70" : ""}`}>
                    <input type="checkbox" className="size-5 accent-green" checked={on} disabled={m.asked || (!on && asking >= find.spaces)} onChange={() => onToggle(m.villa.id)} />
                    <span className="min-w-0 flex-1"><strong>Villa {m.villa.number}</strong> <span className="text-sm text-muted">{PHASE_NAMES[m.villa.phase]}</span><br /><span className="text-sm">{m.asked ? "Already asked, waiting for an answer" : `${spacesLabel(m.free)} free · about ${walkMinutes(m.walk)} min walk`}</span></span>
                  </label>
                </li>
              );
            })}
          </ul>
          <p className="text-sm text-muted">Walking times are estimates.</p>
        </>
      )}
      <Field label="Message (optional)" value={message} maxLength={200} placeholder="e.g. birthday party, mostly small cars" onChange={(e) => setMessage(e.target.value)} />
      <ErrorNote>{error}</ErrorNote>
      <div className="grid gap-2">
        {matches.length > 0 && <button type="button" className="btn-main" disabled={busy || plan.length === 0} onClick={send}>{plan.length > 1 ? `Send ${plan.length} requests` : "Send request"}</button>}
        <button type="button" className={matches.length ? "btn-quiet" : "btn-main"} disabled={busy} onClick={post}>Post to everyone: I need {spacesLabel(find.spaces)}</button>
      </div>
    </div>
  );
}
