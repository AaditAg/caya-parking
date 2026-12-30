import type { MapData, MapNeed, MapOffer, MapVilla } from "@/server/queries";
import { contains, freeThroughout, usageAt, type Window } from "./capacity";
import { PHASE_NAMES, spacesLabel } from "./labels";
import { formatTime } from "./time";

/** "booked" is a space I have at another villa. "hosting" is one of my own spaces, taken by a neighbour. */
export type Bay = "available" | "pending" | "booked" | "hosting" | "none";

/** What the two driveway bays show at one moment. */
export function baysAt(data: MapData, villaId: number, t: number): [Bay, Bay] {
  const mine = data.mine.filter((m) => m.villaId === villaId);
  const booked = usageAt(mine.filter((m) => m.kind === "booked"), t);
  const pending = usageAt(mine.filter((m) => m.kind === "pending"), t);
  // My unanswered requests don't reserve anything, but they are shown in place of a free bay.
  const waiting = villaId === data.myVillaId ? 0 : pending;
  const free = Math.max(0, freeAt(data, villaId, t) - waiting);
  const bays: Bay[] = [...Array<Bay>(booked).fill(villaId === data.myVillaId ? "hosting" : "booked"), ...Array<Bay>(pending).fill("pending"), ...Array<Bay>(free).fill("available"), "none", "none"];
  return [bays[0], bays[1]];
}
export const freeAt = (data: MapData, villaId: number, t: number) =>
  data.offers.reduce((n, o) => (o.villaId === villaId ? n + usageAt(o.free, t) : n), 0);

export const needAt = (data: MapData, villaId: number, t: number): MapNeed | undefined =>
  data.needs.find((n) => n.villaId === villaId && n.startAt <= t && t < n.endAt);

export function describeVilla(v: MapVilla, bays: readonly Bay[], need: MapNeed | undefined, mine: boolean): string {
  const count = (b: Bay) => bays.filter((x) => x === b).length;
  const parts = [
    count("booked") && `${spacesLabel(count("booked"))} booked`,
    count("hosting") && `${spacesLabel(count("hosting"))} booked by a neighbour`,
    count("pending") && `${spacesLabel(count("pending"))} waiting for an answer`,
    count("available") && `${spacesLabel(count("available"))} available`,
  ].filter(Boolean);
  return `Villa ${v.number}, ${PHASE_NAMES[v.phase]}${mine ? ", your villa" : ""}. ${parts.length ? parts.join(", ") : "Nothing offered"}.${need ? ` Needs ${spacesLabel(need.spaces - need.filled)}.` : ""}`;
}

export interface Match { villa: MapVilla; offer: MapOffer; free: number }
/** The best single offer at each other villa that covers the whole window. */
export function matchOffers(data: MapData, w: Window): Match[] {
  const villas = new Map(data.villas.map((v) => [v.id, v]));
  const best = new Map<number, Match>();
  for (const offer of data.offers) {
    if (offer.villaId === data.myVillaId) continue;
    const free = freeThroughout(offer.free, w);
    const villa = villas.get(offer.villaId);
    if (free > 0 && villa && free > (best.get(offer.villaId)?.free ?? 0)) best.set(offer.villaId, { villa, offer, free });
  }
  return [...best.values()];
}
/** My unanswered request already covers part of this window. */
export const alreadyAsked = (data: MapData, villaId: number, w: Window) =>
  data.mine.some((m) => m.villaId === villaId && m.kind === "pending" && m.role === "host" && (contains(w, m) || (m.startAt < w.endAt && w.startAt < m.endAt)));

export function freeUntil(offer: MapOffer, t: number): string {
  const s = offer.free.find((x) => x.startAt <= t && t < x.endAt);
  return s ? formatTime(s.endAt) : "";
}
