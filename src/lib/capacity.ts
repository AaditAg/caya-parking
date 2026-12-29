import { MAX_DURATION } from "./time";

/** Pure capacity rules, shared by the server and the map. Windows are half-open: [start, end). */
export const VILLA_SPACES = 2;

export interface Slot {
  startAt: number;
  endAt: number;
  spaces: number;
}
export interface Window {
  startAt: number;
  endAt: number;
}

export const overlaps = (a: Window, b: Window) => a.startAt < b.endAt && b.startAt < a.endAt;
export const contains = (outer: Window, inner: Window) => outer.startAt <= inner.startAt && inner.endAt <= outer.endAt;

export const usageAt = (slots: readonly Slot[], t: number) =>
  slots.reduce((sum, s) => (s.startAt <= t && t < s.endAt ? sum + s.spaces : sum), 0);

/** The most spaces in use at any single moment inside the window. */
export function peakUsage(slots: readonly Slot[], window: Window): number {
  const relevant = slots.filter((s) => overlaps(s, window));
  // Usage only rises when a slot starts, so checking those moments is enough.
  const moments = [window.startAt, ...relevant.map((s) => s.startAt).filter((t) => t > window.startAt)];
  return Math.max(0, ...moments.map((t) => usageAt(relevant, t)));
}

/** Can `add` join `existing` without ever passing `limit`? */
export const fits = (existing: readonly Slot[], add: Slot, limit = VILLA_SPACES) => peakUsage(existing, add) + add.spaces <= limit;

/** The parts of an offer that still have free spaces, merged where the number is unchanged. */
export function freeSegments(offer: Slot, taken: readonly Slot[], from = -Infinity): Slot[] {
  const start = Math.max(offer.startAt, from);
  const cuts = [start, ...taken.flatMap((t) => [t.startAt, t.endAt]), offer.endAt].filter((t) => t >= start && t <= offer.endAt);
  const times = [...new Set(cuts)].sort((a, b) => a - b);
  const out: Slot[] = [];
  for (let i = 0; i + 1 < times.length; i++) {
    const spaces = offer.spaces - usageAt(taken, times[i]);
    if (spaces <= 0) continue;
    const last = out[out.length - 1];
    if (last && last.endAt === times[i] && last.spaces === spaces) last.endAt = times[i + 1];
    else out.push({ startAt: times[i], endAt: times[i + 1], spaces });
  }
  return out;
}

/** Spaces free for the whole window, given segments from `freeSegments`. */
export function freeThroughout(segments: readonly Slot[], window: Window): number {
  let cursor = window.startAt;
  let min = Infinity;
  for (const s of segments) {
    if (s.endAt <= cursor) continue;
    if (s.startAt > cursor) return 0;
    min = Math.min(min, s.spaces);
    cursor = s.endAt;
    if (cursor >= window.endAt) return min;
  }
  return 0;
}

/**
 * The offer a private ask should use, and how long that offer must become to cover it. An ask for 9 to 11:30 uses a
 * space already offered from 9 to 11, rather than taking the villa's other one.
 */
export function offerToStretch<O extends Slot & { id: string }>(offers: O[], approved: (offerId: string) => Slot[], ask: Slot): { offer: O; window: Window } | null {
  for (const offer of offers) {
    if (!overlaps(offer, ask) || !fits(approved(offer.id), ask, offer.spaces)) continue;
    const window = { startAt: Math.min(offer.startAt, ask.startAt), endAt: Math.max(offer.endAt, ask.endAt) };
    if (window.endAt - window.startAt <= MAX_DURATION) return { offer, window };
  }
  return null;
}
