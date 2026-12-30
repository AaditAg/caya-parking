"use client";

import { BayMark } from "./map/VillaShape";
import type { Bay } from "@/lib/status";

const NAMES: Record<Bay, string> = { available: "Free", pending: "Waiting", booked: "Booked", hosting: "Booked by a neighbour", none: "Not offered" };
const LOOK: Record<Bay, string> = { available: "bg-[#23874f] text-white", pending: "bg-[#f2b43c] text-[#3d2c00]", booked: "bg-[#2563b8] text-white", hosting: "bg-[#7b3fa3] text-white", none: "bg-[#ece6d8] text-ink border-2 border-dashed border-[#9b9079]" };

const Mark = ({ state }: { state: Bay }) => (state === "none" ? null : <svg width="26" height="26" viewBox="-6 -6 12 12" aria-hidden="true"><BayMark state={state} /></svg>);

/** A close-up of a villa's two bays. */
export function Driveway({ bays }: { bays: readonly Bay[] }) {
  return (
    <div className="flex gap-2 rounded-2xl bg-[#f3e9d3] p-3" aria-label="Driveway spaces" role="group">
      {bays.map((b, i) => <div key={i} className={`flex h-20 flex-1 flex-col items-center justify-center gap-1 rounded-xl text-sm font-semibold ${LOOK[b]}`}><Mark state={b} />{NAMES[b]}</div>)}
    </div>
  );
}
/** Tap the bays you want to share. At least one always stays selected. */
export function BayPicker({ spaces, onChange }: { spaces: number; onChange: (n: number) => void }) {
  return (
    <fieldset>
      <legend className="label">Tap the spaces you can share</legend>
      <div className="flex gap-2 rounded-2xl bg-[#f3e9d3] p-3">
        {[1, 2].map((n) => {
          const on = spaces >= n;
          return (
            <button key={n} type="button" aria-pressed={on} aria-label={`Space ${n}`} onClick={() => onChange(on && spaces > 1 ? spaces - 1 : on ? spaces : n)} className={`flex h-20 flex-1 flex-col items-center justify-center gap-1 rounded-xl text-sm font-semibold ${LOOK[on ? "available" : "none"]}`}>
              <Mark state={on ? "available" : "none"} />{on ? "Sharing" : "Keep for me"}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
export function Stepper({ label, value, min = 1, max, onChange }: { label: string; value: number; min?: number; max: number; onChange: (n: number) => void }) {
  return (
    <div role="group" aria-label={label}>
      <span className="label">{label}</span>
      <div className="inline-flex items-center rounded-xl border border-[#8d8570] bg-white">
        <button type="button" className="size-11 text-xl font-bold disabled:opacity-40" aria-label="Fewer" disabled={value <= min} onClick={() => onChange(value - 1)}>−</button>
        <output className="w-10 text-center text-lg font-bold" aria-live="polite">{value}</output>
        <button type="button" className="size-11 text-xl font-bold disabled:opacity-40" aria-label="More" disabled={value >= max} onClick={() => onChange(value + 1)}>+</button>
      </div>
    </div>
  );
}
