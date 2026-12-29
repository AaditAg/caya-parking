import { and, eq, gt, inArray, isNotNull, lt } from "drizzle-orm";
import type { DB, Reader, Tx } from "@/db/client";
import { bookings, needs, offers, plates, pledges, reports, requests, users } from "@/db/schema";
import { contains, fits, offerToStretch, overlaps, peakUsage, VILLA_SPACES, type Slot, type Window } from "@/lib/capacity";
import { formatWindow, fromDubaiInput, MAX_DURATION, MINUTE, NOW_GRACE, toDubaiInput } from "@/lib/time";
import { mutate, newId, newToken, notifyCommunity, notifyVilla, plural, requireVilla, UserError, villaNumber, type Actor, type Outbox } from "./core";

/** Dubai wall-clock strings from the form. "now" is resolved here, on the server's clock. */
export interface WindowInput { start: string; end: string }

export function resolveWindow(input: WindowInput, now: number, keepStart?: number): Window {
  let startAt = input.start === "now" ? now : fromDubaiInput(input.start);
  const endAt = fromDubaiInput(input.end);
  if (keepStart !== undefined && input.start === toDubaiInput(keepStart)) startAt = keepStart;
  else if (startAt < now) {
    // A form only has minutes, so the current minute still counts as now.
    if (startAt < now - (now % MINUTE)) throw new UserError("The start time has already passed. Pick a later time, or choose “Start now”.");
    startAt = now;
  }
  if (endAt <= startAt) throw new UserError("The end time needs to be after the start time.");
  if (endAt <= now) throw new UserError("The end time has already passed.");
  if (endAt - startAt > MAX_DURATION) throw new UserError("Parking can be shared for up to 48 hours at a time.");
  return { startAt, endAt };
}

/** Requests expire at their start time. Ones starting right now get a short grace period to be answered. */
const expiryFor = (w: Window, now: number) => (w.startAt - now < MINUTE ? Math.min(now + NOW_GRACE, w.endAt) : w.startAt);

/** Everything reserving this villa's 2 spaces. Bookings are not listed: they sit inside an offer or pledge. */
export async function villaReservations(db: Reader, villaId: number, w: Window, now: number, except: { offerId?: string } = {}): Promise<Slot[]> {
  const o = await db.select().from(offers).where(and(eq(offers.villaId, villaId), eq(offers.status, "active"), lt(offers.startAt, w.endAt), gt(offers.endAt, w.startAt)));
  const p = await db.select().from(pledges).where(and(eq(pledges.villaId, villaId), inArray(pledges.status, ["pending", "accepted"]), lt(pledges.startAt, w.endAt), gt(pledges.endAt, w.startAt)));
  return [...o.filter((x) => x.id !== except.offerId), ...p.filter((x) => x.status === "accepted" || x.expiresAt > now)];
}

async function assertVillaCapacity(tx: Tx, villaId: number, slot: Slot, now: number, except: { offerId?: string } = {}) {
  const existing = await villaReservations(tx, villaId, slot, now, except);
  if (!fits(existing, slot)) {
    const left = VILLA_SPACES - peakUsage(existing, slot);
    throw new UserError(
      left > 0
        ? `Your villa has only ${plural(left)} left at that time. The other is already offered or pledged.`
        : "Both of your spaces are already offered or pledged for some of that time. Edit the existing offer instead.",
      "CAPACITY",
    );
  }
}

const approvedFor = (db: Reader, offerId: string) => db.select().from(requests).where(and(eq(requests.offerId, offerId), eq(requests.status, "approved")));

async function ownOffer(tx: Tx, villaId: number, id: string, now: number) {
  const [offer] = await tx.select().from(offers).where(and(eq(offers.id, id), eq(offers.villaId, villaId)));
  if (!offer) throw new UserError("We couldn't find that offer.", "NOT_FOUND");
  if (offer.status !== "active") throw new UserError("That offer has already been withdrawn.");
  if (offer.endAt <= now) throw new UserError("That offer has already ended.");
  return offer;
}

export async function createOffer(db: DB, user: Actor, input: { spaces: number; window: WindowInput; note: string }, now = Date.now()) {
  const actor = requireVilla(user);
  const w = resolveWindow(input.window, now);
  return mutate(db, async (tx) => {
    await assertVillaCapacity(tx, actor.villaId, { ...w, spaces: input.spaces }, now);
    const id = newId();
    await tx.insert(offers).values({ id, villaId: actor.villaId, userId: actor.id, spaces: input.spaces, ...w, note: input.note, createdAt: now });
    return id;
  });
}

async function declinePending(tx: Tx, outbox: Outbox, rows: (typeof requests.$inferSelect)[], ownerVillaId: number, why: string, now: number) {
  const number = await villaNumber(tx, ownerVillaId);
  for (const r of rows) {
    await tx.update(requests).set({ status: "declined" }).where(eq(requests.id, r.id));
    await notifyVilla(tx, outbox, r.villaId, { type: "declined", title: `Villa ${number} can't share after all`, body: `${why} Your request for ${formatWindow(r.startAt, r.endAt, now)} has been closed.`, link: "/parking" }, now);
  }
}

export async function updateOffer(db: DB, user: Actor, input: { id: string; spaces: number; window: WindowInput; note: string }, now = Date.now()) {
  const actor = requireVilla(user);
  return mutate(db, async (tx, outbox) => {
    const offer = await ownOffer(tx, actor.villaId, input.id, now);
    const w = resolveWindow(input.window, now, offer.startAt);
    const slot = { ...w, spaces: input.spaces };
    const approved = await approvedFor(tx, offer.id);
    if (approved.some((r) => !contains(w, r)) || peakUsage(approved, { startAt: Math.min(w.startAt, offer.startAt), endAt: Math.max(w.endAt, offer.endAt) }) > input.spaces) {
      throw new UserError("That change would break a booking you've already approved. Keep the booked time and spaces, or cancel the booking first.", "BREAKS_BOOKING");
    }
    await assertVillaCapacity(tx, actor.villaId, slot, now, { offerId: offer.id });
    await tx.update(offers).set({ ...w, spaces: input.spaces, note: input.note }).where(eq(offers.id, offer.id));
    const pending = await tx.select().from(requests).where(and(eq(requests.offerId, offer.id), eq(requests.status, "pending"), gt(requests.expiresAt, now)));
    await declinePending(tx, outbox, pending.filter((r) => !contains(w, r) || r.spaces > input.spaces), actor.villaId, "The offer has changed.", now);
  });
}

async function cancelRow(tx: Tx, outbox: Outbox, b: typeof bookings.$inferSelect, byVillaId: number, reason: string, now: number) {
  await tx.update(bookings).set({ status: "cancelled", cancelledByVillaId: byVillaId, cancelReason: reason, guestToken: null }).where(eq(bookings.id, b.id));
  if (b.requestId) await tx.update(requests).set({ status: "cancelled" }).where(eq(requests.id, b.requestId));
  if (b.pledgeId) await tx.update(pledges).set({ status: "cancelled" }).where(eq(pledges.id, b.pledgeId));
  await tx.delete(plates).where(eq(plates.bookingId, b.id));
  const other = b.ownerVillaId === byVillaId ? b.hostVillaId : b.ownerVillaId;
  await notifyVilla(tx, outbox, other, { type: "cancelled", title: `Villa ${await villaNumber(tx, byVillaId)} cancelled a booking`, body: `${plural(b.spaces)}, ${formatWindow(b.startAt, b.endAt, now)}. Reason: ${reason}`, link: `/bookings/${b.id}` }, now);
}

async function withdrawRow(tx: Tx, outbox: Outbox, offer: typeof offers.$inferSelect, reason: string, now: number) {
  await tx.update(offers).set({ status: "withdrawn" }).where(eq(offers.id, offer.id));
  for (const b of await liveBookings(tx, offer.id, now)) await cancelRow(tx, outbox, b, offer.villaId, reason, now);
  const pending = await tx.select().from(requests).where(and(eq(requests.offerId, offer.id), eq(requests.status, "pending"), gt(requests.expiresAt, now)));
  await declinePending(tx, outbox, pending, offer.villaId, "The offer was withdrawn.", now);
}

async function liveBookings(tx: Tx, offerId: string, now: number) {
  const ids = (await approvedFor(tx, offerId)).map((r) => r.id);
  return ids.length ? tx.select().from(bookings).where(and(inArray(bookings.requestId, ids), eq(bookings.status, "confirmed"), gt(bookings.endAt, now))) : [];
}

export async function withdrawOffer(db: DB, user: Actor, input: { id: string; confirm: boolean }, now = Date.now()) {
  const actor = requireVilla(user);
  await mutate(db, async (tx, outbox) => {
    const offer = await ownOffer(tx, actor.villaId, input.id, now);
    const affected = (await liveBookings(tx, offer.id, now)).length;
    if (affected && !input.confirm) {
      throw new UserError(`This will cancel ${plural(affected, "confirmed booking")} and let the ${affected === 1 ? "host" : "hosts"} know.`, "CONFIRM");
    }
    await withdrawRow(tx, outbox, offer, "The owner withdrew the offer.", now);
  });
}

/** Sends one or many requests together: either all of them are sent or none are. */
export async function requestSpaces(db: DB, user: Actor, input: { items: { offerId: string; spaces: number }[]; window: WindowInput; message: string }, now = Date.now()) {
  const actor = requireVilla(user);
  const w = resolveWindow(input.window, now);
  if (new Set(input.items.map((i) => i.offerId)).size !== input.items.length) throw new UserError("Each offer can only be requested once.");
  await mutate(db, async (tx, outbox) => {
    const mine = await villaNumber(tx, actor.villaId);
    for (const item of input.items) {
      const [offer] = await tx.select().from(offers).where(eq(offers.id, item.offerId));
      if (!offer || offer.status !== "active" || offer.endAt <= now) throw new UserError("One of those offers is no longer available. Please check the map again.", "GONE");
      if (offer.villaId === actor.villaId) throw new UserError("That's your own villa. You can't request your own spaces.");
      const number = await villaNumber(tx, offer.villaId);
      if (!contains(offer, w)) throw new UserError(`Villa ${number} isn't sharing for all of that time.`);
      const approved = await approvedFor(tx, offer.id);
      if (!fits(approved, { ...w, spaces: item.spaces }, offer.spaces)) throw new UserError(`Villa ${number} doesn't have ${plural(item.spaces)} free for all of that time.`, "CAPACITY");
      const pending = await tx.select().from(requests).where(and(eq(requests.offerId, offer.id), eq(requests.villaId, actor.villaId), eq(requests.status, "pending"), gt(requests.expiresAt, now)));
      if (pending.some((r) => overlaps(r, w))) throw new UserError(`You're already waiting to hear back from villa ${number} for that time.`);
      await tx.insert(requests).values({ id: newId(), offerId: offer.id, villaId: actor.villaId, userId: actor.id, spaces: item.spaces, ...w, expiresAt: expiryFor(w, now), message: input.message, createdAt: now });
      await notifyVilla(tx, outbox, offer.villaId, { type: "request", title: `Villa ${mine} would like ${plural(item.spaces)}`, body: `${formatWindow(w.startAt, w.endAt, now)}. Approve or decline in My Parking.`, link: "/parking" }, now);
    }
  });
}

export async function cancelRequest(db: DB, user: Actor, id: string, now = Date.now()) {
  const actor = requireVilla(user);
  await mutate(db, async (tx, outbox) => {
    const [r] = await tx.select().from(requests).where(and(eq(requests.id, id), eq(requests.villaId, actor.villaId)));
    if (!r || r.status !== "pending" || r.expiresAt <= now) throw new UserError("That request is no longer waiting for an answer.", "NOT_FOUND");
    await tx.update(requests).set({ status: "cancelled" }).where(eq(requests.id, id));
    const [offer] = await tx.select().from(offers).where(eq(offers.id, r.offerId));
    await notifyVilla(tx, outbox, offer.villaId, { type: "cancelled", title: `Villa ${await villaNumber(tx, actor.villaId)} no longer needs your space`, body: `Their request for ${formatWindow(r.startAt, r.endAt, now)} was taken back. There's nothing you need to do.`, link: "/parking" }, now);
  });
}

export async function decideRequest(db: DB, user: Actor, input: { id: string; approve: boolean }, now = Date.now()): Promise<string | null> {
  const actor = requireVilla(user);
  return mutate(db, async (tx, outbox) => {
    const [row] = await tx.select({ r: requests, o: offers }).from(requests).innerJoin(offers, eq(offers.id, requests.offerId)).where(and(eq(requests.id, input.id), eq(offers.villaId, actor.villaId)));
    if (!row) throw new UserError("We couldn't find that request.", "NOT_FOUND");
    const { r, o } = row;
    if (r.status !== "pending") throw new UserError("That request has already been answered.");
    if (r.expiresAt <= now) throw new UserError("That request expired before it was answered.");
    const mine = await villaNumber(tx, actor.villaId);
    const when = formatWindow(r.startAt, r.endAt, now);
    if (!input.approve) {
      await tx.update(requests).set({ status: "declined" }).where(eq(requests.id, r.id));
      await notifyVilla(tx, outbox, r.villaId, { type: "declined", title: `Villa ${mine} can't share this time`, body: `Your request for ${when} was declined. Have a look at the map for other spaces.`, link: "/parking" }, now);
      return null;
    }
    if (o.status !== "active" || !contains(o, r) || !fits(await approvedFor(tx, o.id), r, o.spaces)) {
      throw new UserError("You've already promised those spaces to someone else for some of that time.", "CAPACITY");
    }
    await tx.update(requests).set({ status: "approved" }).where(eq(requests.id, r.id));
    const id = newId();
    await tx.insert(bookings).values({ id, requestId: r.id, ownerVillaId: o.villaId, ownerUserId: actor.id, hostVillaId: r.villaId, hostUserId: r.userId, spaces: r.spaces, startAt: r.startAt, endAt: r.endAt, createdAt: now });
    await notifyVilla(tx, outbox, r.villaId, { type: "approved", title: `Villa ${mine} said yes`, body: `${plural(r.spaces)} booked, ${when}. Contact details are in the booking.`, link: `/bookings/${id}` }, now);
    return id;
  });
}

export async function createNeed(db: DB, user: Actor, input: { spaces: number; window: WindowInput; note: string }, now = Date.now()) {
  const actor = requireVilla(user);
  const w = resolveWindow(input.window, now);
  return mutate(db, async (tx, outbox) => {
    const id = newId();
    await tx.insert(needs).values({ id, villaId: actor.villaId, userId: actor.id, spaces: input.spaces, ...w, expiresAt: expiryFor(w, now), note: input.note, createdAt: now });
    await notifyCommunity(tx, outbox, actor.villaId, { type: "need", title: `Villa ${await villaNumber(tx, actor.villaId)} needs ${plural(input.spaces)}`, body: `${formatWindow(w.startAt, w.endAt, now)}. Can you help?`, link: `/map?need=${id}` }, now);
    return id;
  });
}

/** How many villas one villa can be waiting to hear from after asking them privately. */
const MAX_ASKS = 5;

/** Asks one villa privately, whether or not it has offered anything. Only that villa is told. */
export async function askVilla(db: DB, user: Actor, input: { villaId: number; spaces: number; window: WindowInput; note: string }, now = Date.now()) {
  const actor = requireVilla(user);
  const w = resolveWindow(input.window, now);
  if (input.villaId === actor.villaId) throw new UserError("That's your own villa. You can't request your own spaces.");
  return mutate(db, async (tx, outbox) => {
    const [someone] = await tx.select({ id: users.id }).from(users).where(and(eq(users.villaId, input.villaId), eq(users.active, true))).limit(1);
    if (!someone) throw new UserError("No one from that villa has joined yet, so you can't ask them here.", "NOT_FOUND");
    const waiting = await tx.select().from(needs).where(and(eq(needs.villaId, actor.villaId), isNotNull(needs.targetVillaId), eq(needs.status, "open"), gt(needs.expiresAt, now)));
    if (waiting.some((n) => n.targetVillaId === input.villaId && overlaps(n, w))) throw new UserError("You're already waiting to hear back from that villa for that time.");
    if (waiting.length >= MAX_ASKS) throw new UserError(`You're already waiting for ${MAX_ASKS} villas to answer. Take one back first, or post to everyone with “I need parking”.`);
    const id = newId();
    await tx.insert(needs).values({ id, villaId: actor.villaId, userId: actor.id, targetVillaId: input.villaId, spaces: input.spaces, ...w, expiresAt: expiryFor(w, now), note: input.note, createdAt: now });
    await notifyVilla(tx, outbox, input.villaId, { type: "request", title: `Villa ${await villaNumber(tx, actor.villaId)} is asking to borrow ${plural(input.spaces)}`, body: `${formatWindow(w.startAt, w.endAt, now)}. Only your villa was asked. Say yes or no in My Parking.`, link: "/parking" }, now);
    return id;
  });
}

/** A yes books straight away, because the other villa has already said it wants the space. */
export async function answerAsk(db: DB, user: Actor, input: { id: string; accept: boolean }, now = Date.now()): Promise<string | null> {
  const actor = requireVilla(user);
  return mutate(db, async (tx, outbox) => {
    const [n] = await tx.select().from(needs).where(and(eq(needs.id, input.id), eq(needs.targetVillaId, actor.villaId)));
    if (!n) throw new UserError("We couldn't find that request.", "NOT_FOUND");
    if (n.status === "cancelled") throw new UserError("They no longer need your space.");
    if (n.status !== "open") throw new UserError("That request has already been answered.");
    if (n.expiresAt <= now) throw new UserError("That request expired before it was answered.");
    const mine = await villaNumber(tx, actor.villaId);
    const when = formatWindow(n.startAt, n.endAt, now);
    const slot = { startAt: n.startAt, endAt: n.endAt, spaces: n.spaces };
    // Use a space this villa is already offering at that time, if there is one, by stretching the offer to fit.
    let stretched: ReturnType<typeof offerToStretch<typeof offers.$inferSelect>> = null;
    if (input.accept) {
      const own = await tx.select().from(offers).where(and(eq(offers.villaId, actor.villaId), eq(offers.status, "active"), gt(offers.endAt, now)));
      const taken = own.length ? await tx.select().from(requests).where(and(inArray(requests.offerId, own.map((o) => o.id)), eq(requests.status, "approved"))) : [];
      stretched = offerToStretch(own, (offerId) => taken.filter((r) => r.offerId === offerId), slot);
      if (stretched) {
        const longer = { ...stretched.window, spaces: stretched.offer.spaces };
        if (!fits(await villaReservations(tx, actor.villaId, longer, now, { offerId: stretched.offer.id }), longer)) stretched = null;
      }
      if (!stretched) await assertVillaCapacity(tx, actor.villaId, slot, now);
    }
    await tx.update(needs).set({ status: input.accept ? "accepted" : "declined" }).where(eq(needs.id, n.id));
    if (!input.accept) {
      await notifyVilla(tx, outbox, n.villaId, { type: "declined", title: `Villa ${mine} can't share this time`, body: `You asked about ${when}. Have a look at the map for other spaces, or post to everyone.`, link: "/parking" }, now);
      return null;
    }
    const sourceId = newId();
    if (stretched) {
      await tx.update(offers).set(stretched.window).where(eq(offers.id, stretched.offer.id));
      await tx.insert(requests).values({ id: sourceId, offerId: stretched.offer.id, villaId: n.villaId, userId: n.userId, ...slot, expiresAt: n.expiresAt, message: n.note, status: "approved", createdAt: now });
    } else {
      await tx.insert(pledges).values({ id: sourceId, needId: n.id, villaId: actor.villaId, userId: actor.id, ...slot, expiresAt: n.expiresAt, status: "accepted", createdAt: now });
    }
    const id = newId();
    await tx.insert(bookings).values({ id, ...(stretched ? { requestId: sourceId } : { pledgeId: sourceId }), ownerVillaId: actor.villaId, ownerUserId: actor.id, hostVillaId: n.villaId, hostUserId: n.userId, ...slot, createdAt: now });
    await notifyVilla(tx, outbox, n.villaId, { type: "approved", title: `Villa ${mine} said yes`, body: `${plural(n.spaces)} booked, ${when}. Contact details are in the booking.`, link: `/bookings/${id}` }, now);
    return id;
  });
}

const pledgesFor = (db: Reader, needId: string) => db.select().from(pledges).where(eq(pledges.needId, needId));
const acceptedSpaces = (rows: { status: string; spaces: number }[]) => rows.reduce((n, p) => (p.status === "accepted" ? n + p.spaces : n), 0);

async function releasePledges(tx: Tx, outbox: Outbox, needId: string, hostVillaId: number, why: string, now: number) {
  const live = (await pledgesFor(tx, needId)).filter((p) => p.status === "pending" && p.expiresAt > now);
  for (const p of live) {
    await tx.update(pledges).set({ status: "declined" }).where(eq(pledges.id, p.id));
    await notifyVilla(tx, outbox, p.villaId, { type: "declined", title: `Villa ${await villaNumber(tx, hostVillaId)} is sorted, thank you`, body: `${why} Your ${plural(p.spaces)} for ${formatWindow(p.startAt, p.endAt, now)} ${p.spaces === 1 ? "is" : "are"} yours again.`, link: "/parking" }, now);
  }
}

/** Stops new help coming in. Bookings already confirmed stay in place. */
export async function closeNeed(db: DB, user: Actor, id: string, now = Date.now()) {
  const actor = requireVilla(user);
  await mutate(db, async (tx, outbox) => {
    const [need] = await tx.select().from(needs).where(and(eq(needs.id, id), eq(needs.villaId, actor.villaId)));
    if (!need || need.status !== "open") throw new UserError("That post is already closed.", "NOT_FOUND");
    await tx.update(needs).set({ status: "cancelled" }).where(eq(needs.id, id));
    if (need.targetVillaId !== null) {
      if (need.expiresAt > now) await notifyVilla(tx, outbox, need.targetVillaId, { type: "cancelled", title: `Villa ${await villaNumber(tx, actor.villaId)} no longer needs your space`, body: `They had asked about ${formatWindow(need.startAt, need.endAt, now)}. There's nothing you need to do.`, link: "/parking" }, now);
      return;
    }
    await releasePledges(tx, outbox, id, actor.villaId, "They no longer need more parking.", now);
  });
}

export async function createPledge(db: DB, user: Actor, input: { needId: string; spaces: number }, now = Date.now()) {
  const actor = requireVilla(user);
  await mutate(db, async (tx, outbox) => {
    const [need] = await tx.select().from(needs).where(eq(needs.id, input.needId));
    if (!need || need.targetVillaId !== null || need.status !== "open" || need.expiresAt <= now) throw new UserError("That post is closed, so no more help is needed.", "GONE");
    if (need.villaId === actor.villaId) throw new UserError("That's your own post. You can't pledge spaces to yourself.");
    const all = await pledgesFor(tx, need.id);
    const left = need.spaces - acceptedSpaces(all);
    if (input.spaces > left) throw new UserError(left > 0 ? `They only need ${plural(left, "more space")}.` : "They already have all the spaces they need.", "CAPACITY");
    if (all.some((p) => p.villaId === actor.villaId && (p.status === "accepted" || (p.status === "pending" && p.expiresAt > now)))) throw new UserError("Your villa has already pledged to this post.");
    const w = { startAt: need.startAt, endAt: need.endAt };
    await assertVillaCapacity(tx, actor.villaId, { ...w, spaces: input.spaces }, now);
    await tx.insert(pledges).values({ id: newId(), needId: need.id, villaId: actor.villaId, userId: actor.id, spaces: input.spaces, ...w, expiresAt: need.expiresAt, createdAt: now });
    await notifyVilla(tx, outbox, need.villaId, { type: "pledge", title: `Villa ${await villaNumber(tx, actor.villaId)} can lend you ${plural(input.spaces)}`, body: `${formatWindow(w.startAt, w.endAt, now)}. Accept it in My Parking to confirm.`, link: "/parking" }, now);
  });
}

export async function withdrawPledge(db: DB, user: Actor, id: string, now = Date.now()) {
  const actor = requireVilla(user);
  await mutate(db, async (tx, outbox) => {
    const [p] = await tx.select().from(pledges).where(and(eq(pledges.id, id), eq(pledges.villaId, actor.villaId)));
    if (!p || p.status !== "pending" || p.expiresAt <= now) throw new UserError("That pledge is no longer waiting for an answer.", "NOT_FOUND");
    await tx.update(pledges).set({ status: "cancelled" }).where(eq(pledges.id, id));
    const [need] = await tx.select().from(needs).where(eq(needs.id, p.needId));
    await notifyVilla(tx, outbox, need.villaId, { type: "cancelled", title: `Villa ${await villaNumber(tx, actor.villaId)} took back a pledge`, body: `${plural(p.spaces)} for ${formatWindow(p.startAt, p.endAt, now)}.`, link: "/parking" }, now);
  });
}

export async function decidePledge(db: DB, user: Actor, input: { id: string; accept: boolean }, now = Date.now()): Promise<string | null> {
  const actor = requireVilla(user);
  return mutate(db, async (tx, outbox) => {
    const [row] = await tx.select({ p: pledges, n: needs }).from(pledges).innerJoin(needs, eq(needs.id, pledges.needId)).where(and(eq(pledges.id, input.id), eq(needs.villaId, actor.villaId)));
    if (!row) throw new UserError("We couldn't find that pledge.", "NOT_FOUND");
    const { p, n } = row;
    if (p.status !== "pending") throw new UserError("That pledge has already been answered.");
    if (p.expiresAt <= now) throw new UserError("That pledge expired before it was answered.");
    const mine = await villaNumber(tx, actor.villaId);
    const when = formatWindow(p.startAt, p.endAt, now);
    if (!input.accept) {
      await tx.update(pledges).set({ status: "declined" }).where(eq(pledges.id, p.id));
      await notifyVilla(tx, outbox, p.villaId, { type: "declined", title: `Villa ${mine} won't need your space`, body: `Thanks for offering. Your ${plural(p.spaces)} for ${when} ${p.spaces === 1 ? "is" : "are"} yours again.`, link: "/parking" }, now);
      return null;
    }
    const total = acceptedSpaces(await pledgesFor(tx, n.id)) + p.spaces;
    if (n.status !== "open" || total > n.spaces) throw new UserError(`Accepting this would go over the ${plural(n.spaces)} you asked for.`, "CAPACITY");
    await tx.update(pledges).set({ status: "accepted" }).where(eq(pledges.id, p.id));
    const id = newId();
    await tx.insert(bookings).values({ id, pledgeId: p.id, ownerVillaId: p.villaId, ownerUserId: p.userId, hostVillaId: n.villaId, hostUserId: actor.id, spaces: p.spaces, startAt: p.startAt, endAt: p.endAt, createdAt: now });
    await notifyVilla(tx, outbox, p.villaId, { type: "approved", title: `Villa ${mine} accepted your ${plural(p.spaces)}`, body: `Booked for ${when}. Contact details are in the booking.`, link: `/bookings/${id}` }, now);
    if (total === n.spaces) await releasePledges(tx, outbox, n.id, actor.villaId, "They have all the spaces they need.", now);
    return id;
  });
}

async function liveBooking(tx: Tx, villaId: number, id: string) {
  const [b] = await tx.select().from(bookings).where(eq(bookings.id, id));
  if (!b || (b.ownerVillaId !== villaId && b.hostVillaId !== villaId)) throw new UserError("We couldn't find that booking.", "NOT_FOUND");
  return b;
}

export async function cancelBooking(db: DB, user: Actor, input: { id: string; reason: string }, now = Date.now()) {
  const actor = requireVilla(user);
  await mutate(db, async (tx, outbox) => {
    const b = await liveBooking(tx, actor.villaId, input.id);
    if (b.status !== "confirmed") throw new UserError("That booking is already cancelled.");
    if (b.endAt <= now) throw new UserError("That booking has already finished.");
    await cancelRow(tx, outbox, b, actor.villaId, input.reason, now);
  });
}

export async function setPlates(db: DB, user: Actor, input: { bookingId: string; plates: string[] }, now = Date.now()) {
  const actor = requireVilla(user);
  await mutate(db, async (tx) => {
    const b = await liveBooking(tx, actor.villaId, input.bookingId);
    if (b.hostVillaId !== actor.villaId) throw new UserError("Only the host can add guest number plates.");
    if (b.status !== "confirmed" || b.endAt <= now) throw new UserError("This booking is over, so plates can't be changed.");
    if (input.plates.length > b.spaces) throw new UserError(`This booking is for ${plural(b.spaces)}, so you can add up to ${plural(b.spaces, "plate")}.`);
    await tx.delete(plates).where(eq(plates.bookingId, b.id));
    if (input.plates.length) await tx.insert(plates).values(input.plates.map((plate) => ({ id: newId(), bookingId: b.id, plate })));
  });
}

/** Turns the guest directions link on or off. Turning it on again makes a new link, so an old one never comes back. */
export async function setGuestLink(db: DB, user: Actor, input: { bookingId: string; on: boolean }, now = Date.now()) {
  const actor = requireVilla(user);
  await mutate(db, async (tx) => {
    const b = await liveBooking(tx, actor.villaId, input.bookingId);
    if (b.hostVillaId !== actor.villaId) throw new UserError("Only the host can share directions with guests.");
    if (b.status !== "confirmed" || b.endAt <= now) throw new UserError("This booking is over, so there's nothing to share.");
    if (input.on === (b.guestToken !== null)) return;
    await tx.update(bookings).set({ guestToken: input.on ? newToken() : null }).where(eq(bookings.id, b.id));
  });
}

export async function reportProblem(db: DB, user: Actor, input: { bookingId: string; category: string; details: string }, now = Date.now()) {
  const actor = requireVilla(user);
  await mutate(db, async (tx) => {
    await liveBooking(tx, actor.villaId, input.bookingId);
    await tx.insert(reports).values({ id: newId(), bookingId: input.bookingId, userId: actor.id, category: input.category, details: input.details, createdAt: now });
  });
}

/** Clears everything a villa has open. Used when its last resident is deactivated. */
export async function releaseVilla(tx: Tx, outbox: Outbox, villaId: number, now: number) {
  const reason = "This villa is no longer using Caya Parking.";
  for (const o of await tx.select().from(offers).where(and(eq(offers.villaId, villaId), eq(offers.status, "active"), gt(offers.endAt, now)))) await withdrawRow(tx, outbox, o, reason, now);
  for (const n of await tx.select().from(needs).where(and(eq(needs.villaId, villaId), eq(needs.status, "open"), gt(needs.endAt, now)))) {
    await tx.update(needs).set({ status: "cancelled" }).where(eq(needs.id, n.id));
    await releasePledges(tx, outbox, n.id, villaId, "The post was closed.", now);
  }
  for (const n of await tx.select().from(needs).where(and(eq(needs.targetVillaId, villaId), eq(needs.status, "open"), gt(needs.expiresAt, now)))) {
    await tx.update(needs).set({ status: "declined" }).where(eq(needs.id, n.id));
    await notifyVilla(tx, outbox, n.villaId, { type: "declined", title: `Villa ${await villaNumber(tx, villaId)} can't share this time`, body: `You asked about ${formatWindow(n.startAt, n.endAt, now)}. Have a look at the map for other spaces.`, link: "/parking" }, now);
  }
  await tx.update(requests).set({ status: "cancelled" }).where(and(eq(requests.villaId, villaId), eq(requests.status, "pending")));
  await tx.update(pledges).set({ status: "cancelled" }).where(and(eq(pledges.villaId, villaId), eq(pledges.status, "pending")));
  const live = await tx.select().from(bookings).where(and(eq(bookings.status, "confirmed"), gt(bookings.endAt, now)));
  for (const b of live) if (b.ownerVillaId === villaId || b.hostVillaId === villaId) await cancelRow(tx, outbox, b, villaId, reason, now);
}
