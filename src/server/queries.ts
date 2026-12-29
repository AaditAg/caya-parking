import { and, count, desc, eq, gt, inArray, isNull, or } from "drizzle-orm";
import type { DB } from "@/db/client";
import { bookings, changes, needs, notifications, offers, plates, pledges, requests, users, villas } from "@/db/schema";
import { contains, freeSegments, offerToStretch, type Slot } from "@/lib/capacity";
import { nearestGate, type GateId } from "@/lib/graph";
import { DAY, GUEST_LINK_GRACE } from "@/lib/time";
import { requireVilla, villaNumbers, type Actor } from "./core";
import { PLATE_RETENTION } from "./maintenance";

export interface MapVilla { id: number; number: number; phase: "caya" | "caya2"; cluster: string; x: number; y: number; rotation: number; frontage: number; rear: number; depth: number }
/** Only free time is sent. A fully booked villa therefore looks the same as one with nothing offered. */
export interface MapOffer { id: string; villaId: number; note: string; free: Slot[] }
export interface MapNeed { id: string; villaId: number; spaces: number; filled: number; startAt: number; endAt: number; note: string; pledged: boolean }
export interface MapMine extends Slot { id: string; villaId: number; kind: "pending" | "booked"; role: "host" | "owner" }
export interface MapData { now: number; myVillaId: number | null; villas: MapVilla[]; offers: MapOffer[]; needs: MapNeed[]; mine: MapMine[]; /** Villas with someone registered, so they can be asked privately. */ joined: number[] }

export async function getMapData(db: DB, actor: Actor, now = Date.now()): Promise<MapData> {
  const me = actor.villaId ?? -1;
  const [v, o, n, j] = await Promise.all([
    db.select({ id: villas.id, number: villas.number, phase: villas.phase, cluster: villas.cluster, x: villas.x, y: villas.y, rotation: villas.rotation, frontage: villas.frontage, rear: villas.rear, depth: villas.depth }).from(villas).orderBy(villas.number),
    db.select().from(offers).where(and(eq(offers.status, "active"), gt(offers.endAt, now))),
    db.select().from(needs).where(and(eq(needs.status, "open"), gt(needs.expiresAt, now), or(isNull(needs.targetVillaId), eq(needs.villaId, me)))),
    db.selectDistinct({ id: users.villaId }).from(users).where(eq(users.active, true)),
  ]);
  const [r, p, b] = await Promise.all([
    o.length ? db.select().from(requests).where(and(inArray(requests.offerId, o.map((x) => x.id)), inArray(requests.status, ["approved", "pending"]))) : [],
    db.select().from(pledges).where(and(inArray(pledges.status, ["accepted", "pending"]), gt(pledges.endAt, now))),
    db.select().from(bookings).where(and(eq(bookings.status, "confirmed"), gt(bookings.endAt, now), or(eq(bookings.ownerVillaId, me), eq(bookings.hostVillaId, me)))),
  ]);
  const offerVilla = new Map(o.map((x) => [x.id, x.villaId]));
  const pick = (s: Slot): Slot => ({ startAt: s.startAt, endAt: s.endAt, spaces: s.spaces });
  return {
    now,
    myVillaId: actor.villaId,
    villas: v,
    offers: o
      .map((x) => ({ id: x.id, villaId: x.villaId, note: x.note, free: freeSegments(x, r.filter((q) => q.offerId === x.id && q.status === "approved"), now) }))
      .filter((x) => x.free.length > 0),
    needs: n
      .filter((x) => x.targetVillaId === null)
      .map((x) => ({
        id: x.id, villaId: x.villaId, spaces: x.spaces, startAt: x.startAt, endAt: x.endAt, note: x.note,
        filled: p.filter((q) => q.needId === x.id && q.status === "accepted").reduce((s, q) => s + q.spaces, 0),
        pledged: p.some((q) => q.needId === x.id && q.villaId === me && (q.status === "accepted" || q.expiresAt > now)),
      }))
      .filter((x) => x.filled < x.spaces),
    joined: j.flatMap((x) => (x.id === null ? [] : [x.id])),
    mine: [
      ...n.filter((x) => x.targetVillaId !== null).map((x): MapMine => ({ id: x.id, ...pick(x), kind: "pending", role: "host", villaId: x.targetVillaId! })),
      ...b.map((x): MapMine => ({ id: x.id, ...pick(x), kind: "booked", role: x.ownerVillaId === me ? "owner" : "host", villaId: x.ownerVillaId })),
      ...r.filter((q) => q.villaId === me && q.status === "pending" && q.expiresAt > now).map((q): MapMine => ({ id: q.id, ...pick(q), kind: "pending", role: "host", villaId: offerVilla.get(q.offerId)! })),
      ...p.filter((q) => q.villaId === me && q.status === "pending" && q.expiresAt > now).map((q): MapMine => ({ id: q.id, ...pick(q), kind: "pending", role: "owner", villaId: me })),
    ],
  };
}

type Live = "pending" | "expired";
const live = <S extends string>(row: { status: S; expiresAt: number }, now: number) => (row.status === "pending" && row.expiresAt <= now ? "expired" : row.status) as S | Live;

export async function getDashboard(db: DB, user: Actor, now = Date.now()) {
  const actor = requireVilla(user);
  const me = actor.villaId;
  const since = now - 90 * DAY;
  const [myOffers, incoming, myRequests, allNeeds, myPledges, myBookings, asked] = await Promise.all([
    db.select().from(offers).where(and(eq(offers.villaId, me), gt(offers.endAt, since))).orderBy(offers.startAt),
    db.select({ r: requests }).from(requests).innerJoin(offers, eq(offers.id, requests.offerId)).where(and(eq(offers.villaId, me), inArray(requests.status, ["pending", "approved"]), gt(requests.endAt, now))).orderBy(requests.createdAt),
    db.select({ r: requests, owner: offers.villaId }).from(requests).innerJoin(offers, eq(offers.id, requests.offerId)).where(and(eq(requests.villaId, me), gt(requests.endAt, since))).orderBy(desc(requests.createdAt)),
    db.select().from(needs).where(and(eq(needs.villaId, me), gt(needs.endAt, since))).orderBy(needs.startAt),
    db.select({ p: pledges, host: needs.villaId }).from(pledges).innerJoin(needs, eq(needs.id, pledges.needId)).where(and(eq(pledges.villaId, me), gt(pledges.endAt, since))).orderBy(desc(pledges.createdAt)),
    db.select().from(bookings).where(and(or(eq(bookings.ownerVillaId, me), eq(bookings.hostVillaId, me)), gt(bookings.endAt, since))).orderBy(bookings.startAt),
    db.select().from(needs).where(and(eq(needs.targetVillaId, me), eq(needs.status, "open"), gt(needs.expiresAt, now))).orderBy(needs.createdAt),
  ]);
  const myNeeds = allNeeds.filter((n) => n.targetVillaId === null);
  const myAsks = allNeeds.filter((n) => n.targetVillaId !== null);
  const needPledges = myNeeds.length ? await db.select().from(pledges).where(inArray(pledges.needId, myNeeds.map((n) => n.id))) : [];
  const numbers = await villaNumbers(db, [
    ...asked.map((x) => x.villaId), ...myAsks.map((x) => x.targetVillaId!), ...incoming.map((x) => x.r.villaId), ...myRequests.map((x) => x.owner), ...needPledges.map((x) => x.villaId), ...myPledges.map((x) => x.host),
    ...myBookings.flatMap((x) => [x.ownerVillaId, x.hostVillaId]),
  ]);
  const num = (id: number) => numbers.get(id) ?? id;
  /** Saying yes to a private ask can make one of this villa's offers longer. This is the offer's new time, so they know first. */
  const stretches = (n: Slot) => {
    const found = offerToStretch(myOffers.filter((o) => o.status === "active" && o.endAt > now), (id) => incoming.filter((x) => x.r.offerId === id && x.r.status === "approved").map((x) => x.r), n);
    return found && !contains(found.offer, n) ? found.window : null;
  };
  return {
    offers: myOffers.map((o) => {
      const rs = incoming.filter((x) => x.r.offerId === o.id);
      return { id: o.id, spaces: o.spaces, startAt: o.startAt, endAt: o.endAt, note: o.note, status: o.status, booked: rs.filter((x) => x.r.status === "approved").length };
    }),
    /** `ask` means this villa was asked privately, rather than for a space it had offered. */
    incoming: [...asked.map((n) => ({ id: n.id, ask: true, stretches: stretches(n), villa: num(n.villaId), spaces: n.spaces, startAt: n.startAt, endAt: n.endAt, message: n.note })), ...incoming.filter((x) => live(x.r, now) === "pending").map(({ r }) => ({ id: r.id, ask: false, stretches: null, villa: num(r.villaId), spaces: r.spaces, startAt: r.startAt, endAt: r.endAt, message: r.message }))],
    requests: [
      ...myAsks.map((n) => ({ id: n.id, ask: true, villa: num(n.targetVillaId!), spaces: n.spaces, startAt: n.startAt, endAt: n.endAt, status: n.status === "open" ? (n.expiresAt > now ? ("pending" as const) : ("expired" as const)) : n.status })),
      ...myRequests.map(({ r, owner }) => ({ id: r.id, ask: false, villa: num(owner), spaces: r.spaces, startAt: r.startAt, endAt: r.endAt, status: live(r, now) })),
    ],
    needs: myNeeds.map((n) => {
      const ps = needPledges.filter((p) => p.needId === n.id);
      return {
        id: n.id, spaces: n.spaces, startAt: n.startAt, endAt: n.endAt, note: n.note, status: n.status, open: n.status === "open" && n.expiresAt > now,
        filled: ps.filter((p) => p.status === "accepted").reduce((s, p) => s + p.spaces, 0),
        pledges: ps.filter((p) => live(p, now) === "pending").map((p) => ({ id: p.id, villa: num(p.villaId), spaces: p.spaces })),
      };
    }),
    pledges: myPledges.map(({ p, host }) => ({ id: p.id, villa: num(host), spaces: p.spaces, startAt: p.startAt, endAt: p.endAt, status: live(p, now) })),
    bookings: myBookings.map((b) => ({ id: b.id, role: b.ownerVillaId === me ? ("owner" as const) : ("host" as const), villa: num(b.ownerVillaId === me ? b.hostVillaId : b.ownerVillaId), spaces: b.spaces, startAt: b.startAt, endAt: b.endAt, status: b.status })),
  };
}
export type Dashboard = Awaited<ReturnType<typeof getDashboard>>;

/** Returns null unless the reader belongs to one of the two villas in the booking. */
export async function getBooking(db: DB, actor: Actor, id: string, now = Date.now()) {
  if (actor.villaId === null) return null;
  const [b] = await db.select().from(bookings).where(eq(bookings.id, id));
  if (!b || (b.ownerVillaId !== actor.villaId && b.hostVillaId !== actor.villaId)) return null;
  const role = b.ownerVillaId === actor.villaId ? ("owner" as const) : ("host" as const);
  const rows = await db.select().from(villas).where(inArray(villas.id, [b.ownerVillaId, b.hostVillaId]));
  const owner = rows.find((v) => v.id === b.ownerVillaId)!;
  const host = rows.find((v) => v.id === b.hostVillaId)!;
  const confirmed = b.status === "confirmed";
  // Contact details and plates exist only for confirmed bookings: a cancelled one stops sharing them.
  const [contact] = confirmed ? await db.select({ name: users.name, mobile: users.mobile }).from(users).where(eq(users.id, role === "owner" ? b.hostUserId : b.ownerUserId)) : [];
  const cars = confirmed && b.endAt > now - PLATE_RETENTION ? await db.select({ plate: plates.plate }).from(plates).where(eq(plates.bookingId, b.id)) : [];
  const [offer] = b.requestId ? await db.select({ note: offers.note }).from(offers).innerJoin(requests, eq(requests.offerId, offers.id)).where(eq(requests.id, b.requestId)) : [];
  const gate: GateId = owner.gate ?? nearestGate(owner);
  const place = (v: typeof owner) => ({ id: v.id, number: v.number, phase: v.phase, cluster: v.cluster, x: v.x, y: v.y, rotation: v.rotation, frontage: v.frontage, rear: v.rear, depth: v.depth });
  return {
    id: b.id, role, spaces: b.spaces, startAt: b.startAt, endAt: b.endAt, status: b.status, ended: b.endAt <= now,
    cancelReason: b.cancelReason, cancelledByMe: b.cancelledByVillaId === actor.villaId,
    owner: place(owner), host: place(host), gate, contact: contact ?? null, plates: cars.map((c) => c.plate), note: offer?.note ?? "",
    guestToken: role === "host" && confirmed && b.endAt > now ? b.guestToken : null,
  };
}
export type BookingDetail = NonNullable<Awaited<ReturnType<typeof getBooking>>>;

/**
 * For guests, who have no account: anyone with the link sees this and nothing else. No names, contact details,
 * plates or ids. The other villas are only a shape and a number, as on the street, with nothing about who offers what.
 */
export async function getGuestView(db: DB, token: string, now = Date.now()) {
  const [b] = await db.select().from(bookings).where(and(eq(bookings.guestToken, token), eq(bookings.status, "confirmed"), gt(bookings.endAt, now - GUEST_LINK_GRACE)));
  if (!b) return null;
  const [all, [offer]] = await Promise.all([
    db.select().from(villas),
    b.requestId ? db.select({ note: offers.note }).from(offers).innerJoin(requests, eq(requests.offerId, offers.id)).where(eq(requests.id, b.requestId)) : [],
  ]);
  const shape = (v: (typeof all)[number]) => ({ x: v.x, y: v.y, rotation: v.rotation, frontage: v.frontage, rear: v.rear, depth: v.depth });
  const place = (id: number) => { const v = all.find((x) => x.id === id)!; return { ...shape(v), number: v.number, phase: v.phase }; };
  const owner = all.find((v) => v.id === b.ownerVillaId)!;
  return {
    parking: place(b.ownerVillaId), destination: place(b.hostVillaId), gate: (owner.gate ?? nearestGate(owner)) as GateId,
    others: all.filter((v) => v.id !== b.ownerVillaId && v.id !== b.hostVillaId).map((v) => ({ ...shape(v), number: v.number })),
    spaces: b.spaces, startAt: b.startAt, endAt: b.endAt, note: offer?.note ?? "",
  };
}

export const listNotifications = (db: DB, actor: Actor) =>
  db.select({ id: notifications.id, type: notifications.type, title: notifications.title, body: notifications.body, link: notifications.link, readAt: notifications.readAt, createdAt: notifications.createdAt })
    .from(notifications).where(eq(notifications.userId, actor.id)).orderBy(desc(notifications.createdAt)).limit(100);

/** What every open page asks for every few seconds: unread notifications, and a number that changes when anything does. */
export async function getPulse(db: DB, actor: Actor) {
  const [[{ unread }], [row]] = await Promise.all([
    db.select({ unread: count() }).from(notifications).where(and(eq(notifications.userId, actor.id), isNull(notifications.readAt))),
    db.select({ version: changes.version }).from(changes).where(eq(changes.id, 1)),
  ]);
  return { unread, version: row?.version ?? 0 };
}
export const markRead = (db: DB, actor: Actor, id?: string, now = Date.now()) =>
  db.update(notifications).set({ readAt: now }).where(and(eq(notifications.userId, actor.id), isNull(notifications.readAt), id ? eq(notifications.id, id) : undefined));
