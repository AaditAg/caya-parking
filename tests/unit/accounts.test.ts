import { beforeEach, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { DB } from "@/db/client";
import { passwordResets, users } from "@/db/schema";
import { DAY } from "@/lib/time";
import * as acc from "@/server/accounts";
import { adminEraseUser, adminResetLink, adminSetActive, adminUpdateVilla, getAdminData } from "@/server/admin";
import { assertDemoAllowed, seedDemo } from "@/server/demo";
import { listNotifications } from "@/server/queries";
import { villaReservations } from "@/server/parking";
import { peakUsage } from "@/lib/capacity";
import { NOW, resident, testDb } from "./helpers";

let db: DB;
beforeEach(async () => { db = await testDb(); });
const person = (n: number, villa = 5) => ({ villa, name: `Person ${n}`, email: `p${n}@test.example`, mobile: "+971501234567", password: "long-enough-pw" });

async function makeAdmin() {
  await acc.createAdmin(db, { name: "Admin", email: "admin@test.example", mobile: "+971500000000", password: "long-enough-pw" }, NOW);
  return (await acc.sessionActor(db, (await acc.login(db, { email: "admin@test.example", password: "long-enough-pw" }, "ip", NOW)).token, NOW))!;
}
const enter = (n: number, now = NOW, password = "long-enough-pw") => acc.login(db, { email: `p${n}@test.example`, password }, "ip", now);
async function join(n: number, villa = 5) {
  await acc.register(db, person(n, villa), "ip", NOW);
  return (await db.select().from(users).where(eq(users.email, `p${n}@test.example`)))[0].id;
}

it("logs people in as soon as they sign up, for up to 4 residents a villa", async () => {
  const admin = await makeAdmin();
  await expect(acc.register(db, person(1, 999), "ip", NOW)).rejects.toThrow("no villa 999");
  const { token } = await acc.register(db, person(1), "ip", NOW);
  const user = (await acc.sessionActor(db, token, NOW))!;
  expect(user).toMatchObject({ villaId: 5, role: "resident", emailNeeds: false });
  await enter(1);
  await expect(acc.register(db, person(1), "ip", NOW)).rejects.toThrow("already an account");
  await expect(enter(1, NOW, "wrong-password")).rejects.toThrow("don't match");
  for (const n of [2, 3, 4]) await join(n);
  await expect(join(5)).rejects.toThrow("already has 4");
  await join(6, 7);
  // Deactivating someone makes room, and they can't come back until there is room again.
  await adminSetActive(db, admin, { userId: user.id, active: false }, NOW);
  await join(5);
  await expect(adminSetActive(db, admin, { userId: user.id, active: true }, NOW)).rejects.toThrow("already has 4");
});
it("tells admins who joined by villa only", async () => {
  const admin = await makeAdmin();
  await join(1);
  const notes = await listNotifications(db, admin);
  expect(notes[0].title).toBe("Someone joined from villa 5");
  expect(JSON.stringify(notes)).not.toMatch(/Person|example|\+971/);
});
it("resets a password once, within an hour, and signs out every device", async () => {
  const admin = await makeAdmin();
  const id = await join(1);
  const { token } = await enter(1);
  const link = await acc.resetLinkFor(db, id, NOW);
  const reset = link.split("#")[1];
  const use = (now = NOW) => acc.resetPassword(db, { token: reset, password: "a-brand-new-pw" }, "ip", now);
  await expect(use(NOW + 60 * 60_000)).rejects.toThrow("expired");
  await use();
  await expect(use()).rejects.toThrow("already used");
  expect(await acc.sessionActor(db, token, NOW)).toBeNull();
  await expect(enter(1)).rejects.toThrow("don't match");
  await enter(1, NOW, "a-brand-new-pw");
  const user = (await acc.sessionActor(db, (await enter(1, NOW, "a-brand-new-pw")).token, NOW))!;
  await expect(adminResetLink(db, user, admin.id)).rejects.toThrow("Only admins");
  await expect(adminResetLink(db, admin, admin.id)).rejects.toThrow("their own");
});
it("emails a reset link only to real accounts, but answers everyone the same way", async () => {
  const admin = await makeAdmin();
  await join(1);
  await adminSetActive(db, admin, { userId: await join(2), active: false }, NOW);
  const links = () => db.select().from(passwordResets);
  for (const email of ["nobody@test.example", "p2@test.example"]) await acc.requestReset(db, email, "ip", NOW);
  expect(await links()).toHaveLength(0);
  for (let i = 0; i < 3; i++) await acc.requestReset(db, "p1@test.example", "ip", NOW);
  expect(await links()).toHaveLength(1);
  await expect(acc.requestReset(db, "p1@test.example", "ip", NOW)).rejects.toThrow("Too many attempts");
});
it("erases a former resident's details", async () => {
  const admin = await makeAdmin();
  const id = await join(1);
  await expect(adminEraseUser(db, admin, id)).rejects.toThrow("Deactivate");
  await adminSetActive(db, admin, { userId: id, active: false }, NOW);
  await adminEraseUser(db, admin, id);
  expect(JSON.stringify(await db.select().from(users))).not.toMatch(/Person 1|p1@test|971501234567/);
  expect((await getAdminData(db, admin)).residents).toHaveLength(1);
  await join(1); // the email can be used again
});
it("limits login attempts per account", async () => {
  for (let i = 0; i < 8; i++) await expect(acc.login(db, { email: "x@test.example", password: "nope" }, `ip${i}`, NOW)).rejects.toThrow("don't match");
  await expect(acc.login(db, { email: "x@test.example", password: "nope" }, "other", NOW)).rejects.toThrow("Too many attempts");
});
it("limits sign-ups from one place", async () => {
  for (let i = 0; i < 10; i++) await acc.register(db, person(i, i + 1), "ip", NOW);
  await expect(acc.register(db, person(11), "ip", NOW)).rejects.toThrow("Too many attempts");
});
it("ends sessions the moment a resident is deactivated, and only for admins", async () => {
  const admin = await makeAdmin();
  await join(1, 9);
  const { token } = await enter(1, Date.now());
  const user = (await acc.sessionActor(db, token))!;
  await expect(adminSetActive(db, user, { userId: admin.id, active: false })).rejects.toThrow("Only admins");
  await expect(getAdminData(db, user)).rejects.toThrow("Only admins");
  await adminSetActive(db, admin, { userId: user.id, active: false });
  expect(await acc.sessionActor(db, token)).toBeNull();
  await expect(acc.login(db, { email: user.email, password: "long-enough-pw" }, "ip")).rejects.toThrow("don't match");
  // Correcting a number that is already in use swaps the two villas.
  const { villas } = await getAdminData(db, admin);
  await adminUpdateVilla(db, admin, { ...villas[0], number: 2 });
  const after = (await getAdminData(db, admin)).villas;
  expect(after.find((v) => v.id === 1)!.number).toBe(2);
  expect(after.find((v) => v.id === 2)!.number).toBe(1);
});
it("loads valid demo data only into local development databases", async () => {
  expect(() => assertDemoAllowed("pglite:./x", "production")).toThrow();
  expect(() => assertDemoAllowed("postgresql://caya.example/postgres", undefined)).toThrow();
  for (const now of [Date.now(), NOW, NOW + DAY, NOW + 2 * DAY + 11.9 * 3600_000]) {
    await testDb();
    expect(await seedDemo(db, now)).toMatchObject({ people: 41 });
    const w = { startAt: now - 30 * DAY, endAt: now + 30 * DAY };
    for (let id = 1; id <= 247; id++) expect(peakUsage(await villaReservations(db, id, w, now), w)).toBeLessThanOrEqual(2);
  }
  await resident(db, 1);
  await expect(seedDemo(db)).rejects.toThrow("already has accounts");
});
