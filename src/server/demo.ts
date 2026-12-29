import { and, count, eq } from "drizzle-orm";
import { isLocal, type DB } from "@/db/client";
import { bookings, pledges, requests, users } from "@/db/schema";
import { DAY, dubaiMidnight, dubaiWeekday, HOUR, toDubaiInput } from "@/lib/time";
import { hashPassword } from "./accounts";
import { setMailScheduler, UserError, type VillaActor } from "./core";
import * as p from "./parking";

export const DEMO_PASSWORD = "caya-demo-2026";
/** Waiting for an admin to approve them. */
const DEMO_SIGNUPS = [{ villa: 7, name: "Zara Demo" }, { villa: 120, name: "Adam Demo" }];
const LOGINS = [
  { villa: 1, email: "admin@demo.caya", name: "Amal Demo", role: "admin" as const },
  { villa: 27, email: "host@demo.caya", name: "Hana Demo", role: "resident" as const },
  { villa: 187, email: "owner@demo.caya", name: "Omar Demo", role: "resident" as const },
];
const FIRST = ["Lina", "Sami", "Priya", "Tom", "Noor", "Elena", "Yousef", "Grace", "Ravi", "Maya", "Karim", "Sofia"];
const OFFER_VILLAS = [3, 9, 13, 18, 24, 29, 35, 41, 47, 52, 58, 64, 70, 77, 86, 95, 101, 108, 114, 118, 129, 134, 141, 149, 156, 163, 170, 176, 182, 191, 197, 204, 210, 216, 222, 228, 235, 243];

export function assertDemoAllowed(url: string, env = process.env.NODE_ENV) {
  if (env === "production" || !isLocal(url)) throw new Error("Demo data can only be loaded into a local development database.");
}

export async function seedDemo(db: DB, now = Date.now()) {
  setMailScheduler(() => {});
  const [{ n }] = await db.select({ n: count() }).from(users);
  if (n > 0) throw new UserError("This database already has accounts, so demo data was not added. Delete the data folder to start again.");
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  const people = [...LOGINS, ...OFFER_VILLAS.map((villa, i) => ({ villa, email: `villa${villa}@demo.caya`, name: `${FIRST[i % FIRST.length]} Demo`, role: "resident" as const }))];
  // Numbers use +971 55 000 xxxx, which are placeholders for the demo.
  const rows = people.map((x) => ({ id: `demo-${x.villa}`, villaId: x.villa, name: x.name, email: x.email, mobile: `+97155000${String(x.villa).padStart(4, "0")}`, passwordHash, role: x.role, createdAt: now - 60 * DAY }));
  await db.insert(users).values(rows);
  const as = (villa: number): VillaActor => {
    const u = rows.find((r) => r.villaId === villa)!;
    return { id: u.id, name: u.name, email: u.email, mobile: u.mobile, role: u.role, villaId: villa, muteNeeds: false, emailNeeds: false };
  };
  await db.insert(users).values(DEMO_SIGNUPS.map((s) => ({ id: `demo-signup-${s.villa}`, villaId: s.villa, name: s.name, email: `signup${s.villa}@demo.caya`, mobile: `+97155000${String(s.villa).padStart(4, "0")}`, passwordHash, active: false, pending: true, createdAt: now - DAY })));

  const midnight = dubaiMidnight(now);
  const win = (start: number, end: number): p.WindowInput => ({ start: start <= now ? "now" : toDubaiInput(start), end: toDubaiInput(end) });
  const evening = midnight + 18 * HOUR;
  const tonight = win(evening, Math.max(evening, now) + 9 * HOUR);
  const saturday = midnight + (((6 - dubaiWeekday(now) + 7) % 7) || 7) * DAY;
  const notes = ["Left side of the driveway, please.", "Either side is fine.", "", "Please leave room for the bins.", ""];

  // Every record goes through the same rules as real use, so demo data is always valid.
  const offer: Record<number, string> = {};
  for (const [i, villa] of OFFER_VILLAS.entries()) {
    const window = i % 4 === 3 ? win(saturday + 12 * HOUR, saturday + 26 * HOUR) : i % 4 === 2 ? win(now, now + (20 + (i % 5) * 4) * HOUR) : tonight;
    offer[villa] = await p.createOffer(db, as(villa), { spaces: 1 + (i % 3 === 0 ? 0 : 1), window, note: notes[i % notes.length] }, now);
  }
  const later = win(saturday + 19 * HOUR, saturday + 25 * HOUR);
  offer[187] = await p.createOffer(db, as(187), { spaces: 2, window: win(saturday + 12 * HOUR, saturday + 30 * HOUR), note: "Closest to the park side." }, now);

  // Villa 27 in Caya has a confirmed booking with villa 187 in Caya II.
  const approve = async (host: number, owner: number, spaces: number, window: p.WindowInput, at = now) => {
    await p.requestSpaces(db, as(host), { items: [{ offerId: offer[owner], spaces }], window, message: "Family dinner, we'll be tidy!" }, at);
    const [request] = await db.select().from(requests).where(and(eq(requests.offerId, offer[owner]), eq(requests.villaId, host), eq(requests.status, "pending")));
    return p.decideRequest(db, as(owner), { id: request.id, approve: true }, at);
  };
  const cross = await approve(27, 187, 1, later);
  await p.setPlates(db, as(27), { bookingId: cross!, plates: ["DEMO 101"] }, now);
  await approve(141, 149, 1, win(saturday + 18 * HOUR, saturday + 24 * HOUR));
  // Waiting for an answer.
  await p.requestSpaces(db, as(27), { items: [{ offerId: offer[18], spaces: 1 }], window: later, message: "" }, now);
  await p.requestSpaces(db, as(141), { items: [{ offerId: offer[187], spaces: 1 }], window: later, message: "Two hours would already help." }, now);

  const big = await p.createNeed(db, as(27), { spaces: 4, window: win(saturday + DAY + 19 * HOUR, saturday + DAY + 25 * HOUR), note: "Birthday party, mostly small cars." }, now);
  await p.createPledge(db, as(29), { needId: big, spaces: 2 }, now);
  await p.createPledge(db, as(187), { needId: big, spaces: 1 }, now);
  const [first] = await db.select().from(pledges).where(eq(pledges.villaId, 29));
  await p.decidePledge(db, as(27), { id: first.id, accept: true }, now);
  await p.createNeed(db, as(163), { spaces: 3, window: win(midnight + DAY + 19 * HOUR, midnight + DAY + 24 * HOUR), note: "Family visiting from abroad." }, now);
  await p.createNeed(db, as(108), { spaces: 2, window: win(midnight + 2 * DAY + 17 * HOUR, midnight + 2 * DAY + 22 * HOUR), note: "" }, now);

  // Something in the history, created as if it were last week.
  const past = now - 8 * DAY;
  const old = dubaiMidnight(past) + DAY + 19 * HOUR;
  const lastWeek = { start: toDubaiInput(old), end: toDubaiInput(old + 5 * HOUR) };
  offer[52] = await p.createOffer(db, as(52), { spaces: 1, window: lastWeek, note: "" }, past);
  await approve(27, 52, 1, lastWeek, past);
  return { people: rows.length, bookings: (await db.select({ n: count() }).from(bookings))[0].n };
}
