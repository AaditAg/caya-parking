"use client";

import { DAY, dubaiMidnight, formatDay, formatTime, MINUTE, presetInstant, type Preset } from "@/lib/time";

const PRESETS: [Preset, string][] = [["now", "Now"], ["tonight", "Tonight"], ["weekend", "This weekend"]];
const STEP = 15 * MINUTE;

/** `picked` is null while the map follows the current time. */
export function TimeBar({ picked, preset, now, onPick }: { picked: number | null; preset: Preset | null; now: number; onPick: (t: number | null, preset: Preset | null) => void }) {
  const t = picked ?? now;
  const day = dubaiMidnight(t);
  const today = dubaiMidnight(now);
  const first = day === today ? Math.floor((now - today) / STEP) : 0;
  const slot = Math.max(first, Math.round((t - day) / STEP));
  const set = (d: number, s: number) => onPick(Math.max(now, d + s * STEP), null);
  return (
    <section aria-label="Choose a time to look at" className="min-w-0 flex-1 bg-paper px-3 pt-2 md:pb-2">
      <div className="flex items-center gap-1.5">
        <p className="min-w-0 flex-1 text-sm leading-tight font-bold" data-testid="map-time">{formatDay(t, now)}, <span className="block sm:inline">{formatTime(t)}</span></p>
        {PRESETS.map(([key, label]) => (
          <button key={key} type="button" className="chip px-3 text-[13px]" aria-pressed={preset === key} onClick={() => onPick(key === "now" ? null : presetInstant(key, now), key)}>{label}</button>
        ))}
      </div>
      <div className="flex items-center gap-3">
        <select aria-label="Day" className="min-h-11 rounded-xl border border-[#8d8570] bg-white px-2 text-sm font-semibold" value={day} onChange={(e) => set(Number(e.target.value), Number(e.target.value) === today ? Math.max(slot, Math.floor((now - today) / STEP)) : slot)}>
          {Array.from({ length: 14 }, (_, i) => today + i * DAY).map((d) => <option key={d} value={d}>{formatDay(d, now)}</option>)}
        </select>
        <input type="range" className="slider" aria-label="Time of day" aria-valuetext={`${formatDay(t, now)}, ${formatTime(t)}`} min={first} max={95} step={1} value={Math.min(95, slot)} onChange={(e) => set(day, Number(e.target.value))} />
      </div>
    </section>
  );
}
