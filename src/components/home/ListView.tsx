"use client";

import { useState } from "react";
import type { MapData, MapVilla } from "@/server/queries";
import { PHASE_NAMES, spacesLabel } from "@/lib/labels";
import { freeAt, freeUntil } from "@/lib/status";
import { formatWindow } from "@/lib/time";
import { walkMinutes } from "@/lib/graph";

export type PhaseChoice = "all" | "caya" | "caya2";

export function ListView({ data, t, now, phase, walks, onSelect }: { data: MapData; t: number; now: number; phase: PhaseChoice; walks: Map<number, number>; onSelect: (id: number) => void }) {
  const [min, setMin] = useState(1);
  const inPhase = (v: MapVilla) => phase === "all" || v.phase === phase;
  const byId = new Map(data.villas.map((v) => [v.id, v]));
  const free = data.villas
    .map((v) => ({ v, free: freeAt(data, v.id, t), walk: walks.get(v.id) ?? 0 }))
    .filter((x) => inPhase(x.v) && x.free >= min && x.v.id !== data.myVillaId)
    .sort((a, b) => a.walk - b.walk);
  const needs = data.needs.map((n) => ({ n, v: byId.get(n.villaId)! })).filter((x) => inPhase(x.v)).sort((a, b) => a.n.startAt - b.n.startAt);
  return (
    <div className="h-full overflow-y-auto px-3 pt-16 pb-4">
      <div className="mx-auto max-w-2xl">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-bold">Free spaces</h2>
          <div className="flex gap-2" role="group" aria-label="Spaces needed">
            {[1, 2].map((n) => <button key={n} type="button" className="chip" aria-pressed={min === n} onClick={() => setMin(n)}>{n === 1 ? "1 or more" : "2"}</button>)}
          </div>
        </div>
        {free.length === 0 ? <p className="card mt-3">Nothing is being shared at this time. Try another time, or use “I need parking” to ask everyone.</p> : (
          <ul className="mt-3 space-y-2" data-testid="free-list">
            {free.map(({ v, free: n, walk }) => {
              const offer = data.offers.find((o) => o.villaId === v.id && freeUntil(o, t));
              return (
                <li key={v.id}>
                  <button type="button" className="card flex w-full items-center justify-between gap-3 text-left hover:bg-sand" onClick={() => onSelect(v.id)}>
                    <span><strong>Villa {v.number}</strong> <span className="text-sm text-muted">{PHASE_NAMES[v.phase]}</span><br /><span className="text-sm text-muted">until {offer && freeUntil(offer, t)}{data.myVillaId !== null && ` · about ${walkMinutes(walk)} min walk`}</span></span>
                    <span className="tag bg-green-soft text-green">{spacesLabel(n)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <h2 className="mt-6 font-bold">Neighbours who need parking</h2>
        {needs.length === 0 ? <p className="card mt-3">No one needs parking right now.</p> : (
          <ul className="mt-3 space-y-2">
            {needs.map(({ n, v }) => (
              <li key={n.id}>
                <button type="button" className="card flex w-full items-center justify-between gap-3 text-left hover:bg-sand" onClick={() => onSelect(v.id)}>
                  <span><strong>Villa {v.number}</strong> <span className="text-sm text-muted">{PHASE_NAMES[v.phase]}</span><br /><span className="text-sm text-muted">{formatWindow(n.startAt, n.endAt, now)}</span></span>
                  <span className="tag bg-clay-soft text-clay">Needs {n.spaces - n.filled}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
