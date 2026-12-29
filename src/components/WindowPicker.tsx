"use client";

import { useId } from "react";
import type { WindowInput } from "@/server/parking";
import type { Window } from "@/lib/capacity";
import { DAY, dubaiMidnight, dubaiWeekday, formatWindow, fromDubaiInput, HOUR, MAX_DURATION, toDubaiInput } from "@/lib/time";

export const toWindow = (w: WindowInput, now: number): Window => ({ startAt: w.start === "now" ? now : fromDubaiInput(w.start), endAt: fromDubaiInput(w.end) });

/** Quick choices, so most people never need to touch the date fields. */
export function quickWindows(now: number): { label: string; value: WindowInput }[] {
  const midnight = dubaiMidnight(now);
  const six = midnight + 18 * HOUR;
  const saturday = midnight + (6 - dubaiWeekday(now)) * DAY;
  const evening = (day: number): WindowInput => ({ start: toDubaiInput(day + 18 * HOUR), end: toDubaiInput(day + 26 * HOUR) });
  return [
    { label: "Tonight", value: { start: now >= six ? "now" : toDubaiInput(six), end: toDubaiInput(midnight + 26 * HOUR) } },
    { label: "Tomorrow evening", value: evening(midnight + DAY) },
    ...(saturday > midnight + DAY ? [{ label: "Saturday evening", value: evening(saturday) }] : []),
  ];
}

export function windowProblem(w: WindowInput, now: number): string {
  if (!w.end || !w.start) return "Choose a start and end time.";
  const { startAt, endAt } = toWindow(w, now);
  if (startAt < now - 60_000) return "The start time has already passed.";
  if (endAt <= startAt) return "The end time needs to be after the start time.";
  if (endAt - startAt > MAX_DURATION) return "48 hours is the longest you can choose.";
  return "";
}

export function WindowPicker({ value, now, onChange, fixedStart }: { value: WindowInput; now: number; onChange: (w: WindowInput) => void; fixedStart?: boolean }) {
  const id = useId();
  const problem = windowProblem(value, now);
  const min = toDubaiInput(now);
  return (
    <fieldset className="min-w-0 space-y-3">
      <legend className="label">When?</legend>
      <div className="flex flex-wrap gap-2">
        {quickWindows(now).map((q) => (
          <button key={q.label} type="button" className="chip" aria-pressed={q.value.start === value.start && q.value.end === value.end} onClick={() => onChange(q.value)}>{q.label}</button>
        ))}
        {!fixedStart && <button type="button" className="chip" aria-pressed={value.start === "now"} onClick={() => onChange({ ...value, start: value.start === "now" ? min : "now" })}>Start now</button>}
      </div>
      <div className="grid gap-3 min-[420px]:grid-cols-2 md:grid-cols-1">
        <div className="min-w-0">
          <label className="label" htmlFor={`${id}s`}>From</label>
          {value.start === "now" ? <output id={`${id}s`} className="field bg-sand">Now</output> : <input id={`${id}s`} type="datetime-local" className="field" value={value.start} min={fixedStart ? undefined : min} onChange={(e) => onChange({ ...value, start: e.target.value })} required />}
        </div>
        <div className="min-w-0">
          <label className="label" htmlFor={`${id}e`}>Until</label>
          <input id={`${id}e`} type="datetime-local" className="field" value={value.end} min={min} onChange={(e) => onChange({ ...value, end: e.target.value })} required />
        </div>
      </div>
      <p className={`text-sm ${problem ? "font-medium text-danger" : "text-muted"}`} aria-live="polite">{problem || `${formatWindow(toWindow(value, now).startAt, toWindow(value, now).endAt, now)}, Dubai time`}</p>
    </fieldset>
  );
}
