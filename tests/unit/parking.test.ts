import { beforeEach, describe, expect, it } from "vitest";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { DB } from "@/db/client";
import { bookings, notifications, offers, plates, pledges, requests, users, villas } from "@/db/schema";
import { seedVillas } from "@/db/setup";
import { baysAt, describeVilla } from "@/lib/status";
import { DAY, HOUR, toDubaiInput } from "@/lib/time";
import { mutate, notifyCommunity, notifyVilla, type Outbox } from "@/server/core";
import * as p from "@/server/parking";
import { runMaintenance } from "@/server/maintenance";
import { getBooking, getDashboard, getGuestView, getMapData, getPulse } from "@/server/queries";
import { connect, NOW, on, resident, testDb } from "./helpers";

let db: DB;
beforeEach(async () => { db = await testDb(); });

const evening = on("02T19:00", "03T01:00"); // crosses midnight
const offer = (a: Awaited<ReturnType<typeof resident>>, spaces: number, window = evening) => p.createOffer(db, a, { spaces, window, note: "" }, NOW);
const ask = async (a: Awaited<ReturnType<typeof resident>>, offerId: string, spaces: number, window = evening) => {
  await p.requestSpaces(db, a, { items: [{ offerId, spaces }], window, message: "" }, NOW);
  return (await db.select().from(requests).where(and(eq(requests.villaId, a.villaId), eq(requests.offerId, offerId), eq(requests.status, "pending"))))[0].id;
};

describe("villa capacity", () => {
  it("never goes past 2 spaces across offers and pledges, including over midnight", async () => {
    const a = await resident(db, 10); const host = await resident(db, 20);
    await offer(a, 1);
    const need = await p.createNeed(db, host, { spaces: 4, window: on("03T00:00", "03T03:00"), note: "" }, NOW);
    await expect(p.createPledge(db, a, { needId: need, spaces: 2 }, NOW)).rejects.toThrow("only 1 space left");
    await p.createPledge(db, a, { needId: need, spaces: 1 }, NOW);
    await expect(offer(a, 1, on("03T00:30", "03T02:00"))).rejects.toThrow("already offered or pledged");
    await offer(a, 2, on("03T03:00", "03T05:00")); // back to back
  });
  it("does not count a booking on top of its own offer", async () => {
    const a = await resident(db, 10); const b = await resident(db, 200);
    const o = await offer(a, 1);
    await p.decideRequest(db, a, { id: await ask(b, o, 1), approve: true }, NOW);
    await offer(a, 1);
    await expect(offer(a, 1)).rejects.toThrow();
  });
  it("frees pledged spaces once an unanswered pledge expires", async () => {
    const a = await resident(db, 10); const host = await resident(db, 20);
    const need = await p.createNeed(db, host, { spaces: 2, window: evening, note: "" }, NOW);
    await p.createPledge(db, a, { needId: need, spaces: 2 }, NOW);
    const later = NOW + 7 * HOUR + 60_000;
    await p.createOffer(db, a, { spaces: 2, window: { start: "now", end: evening.end }, note: "" }, later);
    const [pledge] = await db.select().from(pledges);
    await expect(p.decidePledge(db, host, { id: pledge.id, accept: true }, later)).rejects.toThrow("expired");
  });
});

describe("requests", () => {
  it("does not reserve capacity while pending, and stops over-approval", async () => {
    const a = await resident(db, 10); const b = await resident(db, 20); const c = await resident(db, 30);
    const o = await offer(a, 2);
    const r1 = await ask(b, o, 2); const r2 = await ask(c, o, 1);
    await p.decideRequest(db, a, { id: r1, approve: true }, NOW);
    await expect(p.decideRequest(db, a, { id: r2, approve: true }, NOW)).rejects.toThrow("already promised");
    // A back-to-back guest on the same offer is fine.
    await offer(a, 2, on("04T10:00", "04T20:00"));
  });
  it("cannot double-book when approvals arrive at the same moment on separate connections", async () => {
    const a = await resident(db, 10);
    const o = await offer(a, 2);
    const ids: string[] = [];
    for (const villa of [20, 30, 40, 50, 60, 70]) ids.push(await ask(await resident(db, villa), o, 1));
    const connections = await Promise.all(ids.map(connect));
    const results = await Promise.allSettled(ids.map((id, i) => p.decideRequest(connections[i], a, { id, approve: true }, NOW)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(2);
    for (const r of results) if (r.status === "rejected") expect(String(r.reason.message)).toContain("already promised");
    expect(await db.select().from(bookings)).toHaveLength(2);
  });
  it("cannot over-offer when two offers are saved at the same moment", async () => {
    const a = await resident(db, 10);
    const results = await Promise.allSettled((await Promise.all([connect(), connect(), connect()])).map((c) => p.createOffer(c, a, { spaces: 1, window: evening, note: "" }, NOW)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(2);
  });
  it("sends several requests together or not at all", async () => {
    const a = await resident(db, 10); const b = await resident(db, 20); const host = await resident(db, 30);
    const o1 = await offer(a, 1); const o2 = await offer(b, 1);
    await expect(p.requestSpaces(db, host, { items: [{ offerId: o1, spaces: 1 }, { offerId: o2, spaces: 2 }], window: evening, message: "" }, NOW)).rejects.toThrow();
    expect(await db.select().from(requests)).toHaveLength(0);
    await p.requestSpaces(db, host, { items: [{ offerId: o1, spaces: 1 }, { offerId: o2, spaces: 1 }], window: evening, message: "" }, NOW);
    expect(await db.select().from(requests)).toHaveLength(2);
  });
  it("blocks requests to your own villa, outside the offer, or already expired", async () => {
    const a = await resident(db, 10); const flatmate = await resident(db, 10, "Second"); const b = await resident(db, 20);
    const o = await offer(a, 2);
    await expect(ask(flatmate, o, 1)).rejects.toThrow("your own villa");
    await expect(ask(b, o, 1, on("02T18:00", "02T20:00"))).rejects.toThrow("isn't sharing for all");
    const id = await ask(b, o, 1);
    await expect(p.decideRequest(db, a, { id, approve: true }, NOW + 7 * HOUR)).rejects.toThrow("expired");
  });
  it("gives a request that starts now half an hour to be answered", async () => {
    const a = await resident(db, 10); const b = await resident(db, 20);
    const o = await p.createOffer(db, a, { spaces: 1, window: { start: "now", end: evening.end }, note: "" }, NOW);
    const id = await ask(b, o, 1, { start: "now", end: "2026-01-02T20:00" });
    await p.decideRequest(db, a, { id, approve: true }, NOW + 10 * 60_000);
  });
});

describe("time rules", () => {
  const at = (start: string, end: string) => p.resolveWindow({ start, end }, NOW + 30_000);
  it("checks start, end and length", () => {
    expect(() => at("2026-01-02T13:00", "2026-01-02T13:00")).toThrow("after the start");
    expect(() => at("2026-01-02T11:59", "2026-01-02T13:00")).toThrow("already passed");
    expect(() => at("2026-01-02T13:00", "2026-01-04T13:01")).toThrow("48 hours");
    expect(at("2026-01-02T13:00", "2026-01-04T13:00").endAt - at("2026-01-02T13:00", "2026-01-04T13:00").startAt).toBe(48 * HOUR);
    expect(at("2026-01-02T12:00", "2026-01-02T13:00").startAt).toBe(NOW + 30_000);
    expect(at("now", "2026-01-02T13:00").startAt).toBe(NOW + 30_000);
  });
});

describe("needs and pledges", () => {
  it("fills from several villas, never past the total, and releases the rest", async () => {
    const host = await resident(db, 20);
    const helpers = await Promise.all([10, 190, 30].map((n) => resident(db, n)));
    const need = await p.createNeed(db, host, { spaces: 3, window: evening, note: "" }, NOW);
    await expect(p.createPledge(db, host, { needId: need, spaces: 1 }, NOW)).rejects.toThrow("your own post");
    for (const h of helpers) await p.createPledge(db, h, { needId: need, spaces: 2 }, NOW);
    const saved = await db.select().from(pledges);
    const rows = helpers.map((h) => saved.find((x) => x.villaId === h.villaId)!);
    await p.decidePledge(db, host, { id: rows[0].id, accept: true }, NOW);
    await expect(p.decidePledge(db, host, { id: rows[1].id, accept: true }, NOW)).rejects.toThrow("go over");
    await p.withdrawPledge(db, helpers[1], rows[1].id, NOW);
    await p.createPledge(db, helpers[1], { needId: need, spaces: 1 }, NOW);
    const again = (await db.select().from(pledges)).find((x) => x.villaId === 190 && x.status === "pending")!;
    const booking = await p.decidePledge(db, host, { id: again.id, accept: true }, NOW);
    expect((await db.select().from(pledges).where(eq(pledges.id, rows[2].id)))[0].status).toBe("declined");
    await offer(helpers[2], 2); // released
    // Cancelling re-opens the gap.
    await p.cancelBooking(db, helpers[1], { id: booking!, reason: "Plans changed" }, NOW);
    expect((await getDashboard(db, host, NOW)).needs[0]).toMatchObject({ filled: 2, spaces: 3 });
    await offer(helpers[1], 2);
  });
});

describe("changing your mind", () => {
  it("protects approved bookings when an offer is edited", async () => {
    const a = await resident(db, 10); const b = await resident(db, 20);
    const o = await offer(a, 2);
    await p.decideRequest(db, a, { id: await ask(b, o, 2, on("02T20:00", "02T23:00")), approve: true }, NOW);
    const edit = (spaces: number, window: typeof evening) => p.updateOffer(db, a, { id: o, spaces, window, note: "" }, NOW);
    await expect(edit(1, evening)).rejects.toThrow("break a booking");
    await expect(edit(2, on("02T21:00", "03T01:00"))).rejects.toThrow("break a booking");
    await edit(2, on("02T20:00", "02T23:00"));
  });
  it("asks before withdrawing an offer with bookings, then cancels and tells the host", async () => {
    const a = await resident(db, 10); const b = await resident(db, 20);
    const o = await offer(a, 2);
    const booking = await p.decideRequest(db, a, { id: await ask(b, o, 1), approve: true }, NOW);
    await expect(p.withdrawOffer(db, a, { id: o, confirm: false }, NOW)).rejects.toMatchObject({ code: "CONFIRM" });
    await p.withdrawOffer(db, a, { id: o, confirm: true }, NOW);
    expect((await getBooking(db, b, booking!, NOW))!.status).toBe("cancelled");
    expect((await db.select().from(notifications).where(eq(notifications.userId, b.id))).map((n) => n.type)).toContain("cancelled");
    await offer(a, 2);
  });
  it("puts cancelled spaces back on the map", async () => {
    const a = await resident(db, 10); const b = await resident(db, 20); const c = await resident(db, 30);
    const o = await offer(a, 1);
    const booking = await p.decideRequest(db, a, { id: await ask(b, o, 1), approve: true }, NOW);
    expect((await getMapData(db, c, NOW)).offers).toHaveLength(0);
    await p.cancelBooking(db, b, { id: booking!, reason: "Party is off" }, NOW);
    expect((await getMapData(db, c, NOW)).offers).toHaveLength(1);
  });
});

describe("privacy", () => {
  it("never puts names, mobiles or plates in map or dashboard data, and shares them only with the two villas", async () => {
    const a = await resident(db, 10, "Secret Owner"); const b = await resident(db, 200, "Secret Host"); const c = await resident(db, 30, "Nosy");
    const o = await offer(a, 2);
    const id = await ask(b, o, 1);
    const leaks = async () => JSON.stringify([await getMapData(db, c, NOW), await getDashboard(db, c, NOW), await getMapData(db, a, NOW), await getDashboard(db, a, NOW), await db.select().from(notifications)]);
    expect(await leaks()).not.toMatch(/Secret|\+97150/);
    const booking = await p.decideRequest(db, a, { id, approve: true }, NOW);
    await p.setPlates(db, b, { bookingId: booking!, plates: ["A 12345"] }, NOW);
    expect(await leaks()).not.toMatch(/Secret|\+97150|12345/);
    expect(await getBooking(db, c, booking!, NOW)).toBeNull();
    expect(await getBooking(db, a, booking!, NOW)).toMatchObject({ contact: { name: "Secret Host" }, plates: ["A 12345"] });
    expect(await getBooking(db, b, booking!, NOW)).toMatchObject({ contact: { name: "Secret Owner", mobile: a.mobile } });
    await expect(p.setPlates(db, a, { bookingId: booking!, plates: ["B 1"] }, NOW)).rejects.toThrow("Only the host");
    await expect(p.cancelBooking(db, c, { id: booking!, reason: "mischief" }, NOW)).rejects.toThrow("couldn't find");
    // Seven days after the end, plates are hidden and then deleted.
    const later = NOW + 13 * HOUR + 7 * DAY + 60_000;
    expect((await getBooking(db, a, booking!, later))!.plates).toEqual([]);
    await runMaintenance(db, later);
    expect(await db.select().from(plates)).toHaveLength(0);
  });
});

describe("asking one villa", () => {
  const askFor = (who: Awaited<ReturnType<typeof resident>>, villaId: number, spaces = 1, window = evening) => p.askVilla(db, who, { villaId, spaces, window, note: "Are you away?" }, NOW);
  it("is seen only by that villa, and a yes books it", async () => {
    const host = await resident(db, 20); const owner = await resident(db, 10); const other = await resident(db, 30);
    await expect(askFor(host, 99)).rejects.toThrow("has joined yet");
    await expect(askFor(host, 20)).rejects.toThrow("your own villa");
    const id = await askFor(host, 10, 2);
    await expect(askFor(host, 10)).rejects.toThrow("already waiting");
    expect(JSON.stringify([await getMapData(db, other, NOW), await getDashboard(db, other, NOW)])).not.toContain(id);
    expect(await db.select().from(notifications).where(eq(notifications.userId, other.id))).toHaveLength(0);
    expect((await getMapData(db, owner, NOW)).needs).toHaveLength(0);
    expect((await getMapData(db, host, NOW)).mine).toMatchObject([{ villaId: 10, kind: "pending", role: "host" }]);
    expect((await getDashboard(db, owner, NOW)).incoming).toMatchObject([{ ask: true, villa: 20, spaces: 2 }]);
    expect((await getDashboard(db, host, NOW)).requests).toMatchObject([{ ask: true, villa: 10, status: "pending" }]);
    expect((await getDashboard(db, host, NOW)).needs).toHaveLength(0);
    await expect(p.createPledge(db, other, { needId: id, spaces: 1 }, NOW)).rejects.toThrow("closed");
    await expect(p.answerAsk(db, other, { id, accept: true }, NOW)).rejects.toThrow("couldn't find");
    const booking = (await p.answerAsk(db, owner, { id, accept: true }, NOW))!;
    expect(await getBooking(db, host, booking, NOW)).toMatchObject({ role: "host", spaces: 2, contact: { mobile: owner.mobile } });
    await expect(p.answerAsk(db, owner, { id, accept: true }, NOW)).rejects.toThrow("already been answered");
    await expect(offer(owner, 1)).rejects.toThrow("already offered or pledged");
    await p.cancelBooking(db, host, { id: booking, reason: "Plans changed" }, NOW);
    await offer(owner, 2);
  });
  it("stretches an offer that is too short, instead of taking the other space", async () => {
    const owner = await resident(db, 10); const host = await resident(db, 20); const other = await resident(db, 30);
    const morning = on("03T09:00", "03T11:00"); const longer = on("03T09:00", "03T11:30");
    const o = await offer(owner, 1, morning);
    const id = await askFor(host, 10, 1, longer);
    const [shown] = (await getDashboard(db, owner, NOW)).incoming;
    expect(toDubaiInput(shown.stretches!.endAt)).toBe(longer.end);
    const booking = (await p.answerAsk(db, owner, { id, accept: true }, NOW))!;
    expect(toDubaiInput((await db.select().from(offers).where(eq(offers.id, o)))[0].endAt)).toBe(longer.end);
    expect((await getMapData(db, other, NOW)).offers).toHaveLength(0);
    await offer(owner, 1, longer); // the other space was left alone
    await expect(offer(owner, 1, longer)).rejects.toThrow("already offered or pledged");
    await p.cancelBooking(db, host, { id: booking, reason: "Plans changed" }, NOW);
    expect((await getMapData(db, other, NOW)).offers).toHaveLength(2);
  });
  it("can stretch an offer of both spaces, but never past what is really free", async () => {
    const owner = await resident(db, 10); const host = await resident(db, 20); const later = await resident(db, 30);
    const o = await offer(owner, 2, on("03T09:00", "03T11:00"));
    await p.answerAsk(db, owner, { id: await askFor(host, 10, 1, on("03T09:00", "03T11:30")), accept: true }, NOW);
    expect((await getMapData(db, later, NOW)).offers[0].free.map((s) => s.spaces)).toEqual([1]);
    // Another offer already has both spaces from noon, so this one can't grow into it.
    await offer(owner, 2, on("03T12:00", "03T14:00"));
    const id = await askFor(later, 10, 1, on("03T10:00", "03T12:30"));
    await expect(p.answerAsk(db, owner, { id, accept: true }, NOW)).rejects.toThrow();
    expect(toDubaiInput((await db.select().from(offers).where(eq(offers.id, o)))[0].endAt)).toBe("2026-01-03T11:30");
  });
  it("never goes past 2 spaces, even with two yeses at once", async () => {
    const owner = await resident(db, 10);
    const ids = await Promise.all([20, 30, 40].map(async (n) => askFor(await resident(db, n), 10)));
    const links = await Promise.all(ids.map(connect));
    const results = await Promise.allSettled(ids.map((id, i) => p.answerAsk(links[i], owner, { id, accept: true }, NOW)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(2);
    expect(await db.select().from(bookings)).toHaveLength(2);
  });
  it("can be declined, taken back, or run out, and is limited to 5 at a time", async () => {
    const host = await resident(db, 20); const owner = await resident(db, 10);
    const first = await askFor(host, 10);
    expect(await p.answerAsk(db, owner, { id: first, accept: false }, NOW)).toBeNull();
    const second = await askFor(host, 10);
    await p.closeNeed(db, host, second, NOW);
    await expect(p.answerAsk(db, owner, { id: second, accept: true }, NOW)).rejects.toThrow("no longer need");
    const third = await askFor(host, 10);
    await expect(p.answerAsk(db, owner, { id: third, accept: true }, NOW + 7 * HOUR)).rejects.toThrow("expired");
    expect((await getDashboard(db, host, NOW)).requests.map((r) => r.status).sort()).toEqual(["cancelled", "declined", "pending"]);
    for (const n of [30, 40, 50, 60]) { await resident(db, n); await askFor(host, n); }
    await resident(db, 70);
    await expect(askFor(host, 70)).rejects.toThrow("already waiting for 5");
  });
});

describe("emails", () => {
  it("always go out for direct requests, and for open posts only to people who opted in", async () => {
    const sent: Outbox = [];
    const host = await resident(db, 20);
    const keen = await resident(db, 10); const quiet = await resident(db, 30);
    await db.update(users).set({ emailNeeds: true }).where(inArray(users.id, [keen.id, host.id]));
    await mutate(db, async (tx, outbox) => { await notifyCommunity(tx, outbox, 20, { type: "need", title: "Post", body: "Body", link: "/map" }, NOW); sent.push(...outbox.splice(0)); });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: "", bcc: [keen.email] });
    expect(await db.select().from(notifications)).toHaveLength(2); // keen and quiet, in the app
    await mutate(db, async (tx, outbox) => { await notifyVilla(tx, outbox, 30, { type: "request", title: "Ask", body: "Body", link: "/parking" }, NOW); sent.push(...outbox.splice(0)); });
    expect(sent[1].to).toBe(quiet.email);
    expect(host.villaId).toBe(20);
  });
});

describe("guest links", () => {
  it("lets only the host share, shows no personal details, and stops when it should", async () => {
    const a = await resident(db, 10, "Secret Owner"); const b = await resident(db, 200, "Secret Host"); const c = await resident(db, 30);
    const o = await p.createOffer(db, a, { spaces: 1, window: evening, note: "Left side, please" }, NOW);
    const id = (await p.decideRequest(db, a, { id: await ask(b, o, 1), approve: true }, NOW))!;
    await p.setPlates(db, b, { bookingId: id, plates: ["A 12345"] }, NOW);
    const token = async (who = b) => (await getBooking(db, who, id, NOW))!.guestToken;
    const turn = (who: typeof a, on: boolean, now = NOW) => p.setGuestLink(db, who, { bookingId: id, on }, now);
    await expect(turn(a, true)).rejects.toThrow("Only the host");
    await expect(turn(c, true)).rejects.toThrow("couldn't find");
    expect(await token()).toBeNull();
    await turn(b, true);
    const first = (await token())!;
    expect(await token(a)).toBeNull();
    const view = (await getGuestView(db, first, NOW))!;
    expect(view).toMatchObject({ parking: { number: 10 }, destination: { number: 200 }, note: "Left side, please", spaces: 1 });
    expect(view.others).toHaveLength(245);
    expect(Object.keys(view.others[0])).toEqual(["x", "y", "rotation", "frontage", "rear", "depth", "number"]);
    expect(JSON.stringify(view)).not.toMatch(/Secret|\+97150|12345/);
    expect(JSON.stringify(view)).not.toContain(id);
    expect(await getGuestView(db, "guess", NOW)).toBeNull();
    // Sharing again keeps the same link. Turning it off ends it for good.
    await turn(b, true);
    expect(await token()).toBe(first);
    await turn(b, false);
    await turn(b, true);
    const second = (await token())!;
    expect(second).not.toBe(first);
    expect(await getGuestView(db, first, NOW)).toBeNull();
    const end = view.endAt;
    expect(await getGuestView(db, second, end + 2 * HOUR)).not.toBeNull();
    expect(await getGuestView(db, second, end + 3 * HOUR)).toBeNull();
    await expect(turn(b, false, end)).rejects.toThrow("over");
    await p.cancelBooking(db, a, { id, reason: "Plans changed" }, NOW);
    expect(await getGuestView(db, second, NOW)).toBeNull();
  });
});

describe("live updates", () => {
  it("raises the version once per saved change, and not for one that failed", async () => {
    const a = await resident(db, 10); const b = await resident(db, 20);
    const version = async () => (await getPulse(db, a)).version;
    const before = await version();
    const o = await offer(a, 2);
    expect(await version()).toBe(before + 1);
    await expect(offer(a, 1)).rejects.toThrow();
    expect(await version()).toBe(before + 1);
    await ask(b, o, 1);
    expect(await getPulse(db, a)).toEqual({ unread: 1, version: before + 2 });
    expect((await getPulse(db, b)).unread).toBe(0);
  });
});

describe("database safeguards", () => {
  it("has row level security on every table, and no policies that open one up", async () => {
    const tables = await db.execute(sql`select relname, relrowsecurity from pg_class where relnamespace = 'caya'::regnamespace and relkind = 'r'`) as unknown as { rows?: { relrowsecurity: boolean }[] } & { relrowsecurity: boolean }[];
    const rows = tables.rows ?? [...tables];
    expect(rows).toHaveLength(14);
    expect(rows.every((r) => r.relrowsecurity)).toBe(true);
    const policies = await db.execute(sql`select * from pg_policies where schemaname = 'caya'`) as unknown as { rows?: unknown[] } & unknown[];
    expect(policies.rows ?? [...policies]).toHaveLength(0);
  });
  it("refuses impossible rows even if the app's own checks were skipped", async () => {
    const a = await resident(db, 10);
    const id = await offer(a, 1);
    await expect(db.update(offers).set({ spaces: 3 }).where(eq(offers.id, id))).rejects.toThrow();
    await expect(db.update(offers).set({ endAt: 0 }).where(eq(offers.id, id))).rejects.toThrow();
  });
});

describe("villa seed", () => {
  it("keeps admin corrections when run again", async () => {
    await db.update(villas).set({ number: 900, x: 5 }).where(eq(villas.id, 7));
    expect(await seedVillas(db)).toBe(0);
    expect((await db.select().from(villas).where(eq(villas.id, 7)))[0]).toMatchObject({ number: 900, x: 5 });
    expect(await db.select().from(villas)).toHaveLength(247);
  });
  it("uses Dubai time for inputs", () => expect(toDubaiInput(NOW)).toBe("2026-01-02T12:00"));
});

describe("map colours", () => {
  it("tells the owner's side of a booking from the guest's, and shows everyone else nothing", async () => {
    const db = await testDb();
    const [owner, guest, other] = [await resident(db, 10), await resident(db, 20), await resident(db, 30)];
    const window = on("02T14:00", "02T18:00");
    const offerId = await p.createOffer(db, owner, { spaces: 1, window, note: "" }, NOW);
    await p.requestSpaces(db, guest, { items: [{ offerId, spaces: 1 }], window, message: "" }, NOW);
    const [request] = await db.select().from(requests);
    await p.decideRequest(db, owner, { id: request.id, approve: true }, NOW);
    const t = NOW + 3 * HOUR;
    const seen = async (who: typeof owner) => baysAt(await getMapData(db, who, NOW), 10, t);
    expect(await seen(owner)).toEqual(["hosting", "none"]);
    expect(await seen(guest)).toEqual(["booked", "none"]);
    expect(await seen(other)).toEqual(["none", "none"]);
    const data = await getMapData(db, owner, NOW);
    expect(describeVilla(data.villas.find((v) => v.id === 10)!, await seen(owner), undefined, true)).toContain("1 space booked by a neighbour");
  });
});
