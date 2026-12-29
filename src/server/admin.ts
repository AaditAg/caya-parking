import { and, count, desc, eq, notLike } from "drizzle-orm";
import { writeTx, type DB } from "@/db/client";
import { bookings, notifications, passwordResets, reports, sessions, users, villas } from "@/db/schema";
import { nearestGate, type GateId } from "@/lib/graph";
import { assertVillaHasRoom, resetLinkFor } from "./accounts";
import { mutate, UserError, type Actor } from "./core";
import { releaseVilla } from "./parking";

/** Every function here checks the role itself, so no caller can forget to. */
function assertAdmin(actor: Actor) {
  if (actor.role !== "admin") throw new UserError("Only admins can do that.", "FORBIDDEN");
}

export async function getAdminData(db: DB, actor: Actor) {
  assertAdmin(actor);
  const [v, everyone, r] = await Promise.all([
    db.select().from(villas).orderBy(villas.number),
    db.select({ id: users.id, name: users.name, email: users.email, villaId: users.villaId, mobile: users.mobile, role: users.role, active: users.active, pending: users.pending, createdAt: users.createdAt }).from(users).where(notLike(users.email, "%@deleted.invalid")).orderBy(users.villaId, users.name),
    db.select({ r: reports, b: bookings, reporter: users.name, reporterVilla: users.villaId }).from(reports).innerJoin(bookings, eq(bookings.id, reports.bookingId)).innerJoin(users, eq(users.id, reports.userId)).orderBy(desc(reports.createdAt)).limit(200),
  ]);
  const u = everyone.filter((x) => !x.pending);
  const num = new Map(v.map((x) => [x.id, x.number]));
  return {
    villas: v.map((x) => ({ ...x, suggestedGate: nearestGate(x), residents: u.filter((q) => q.villaId === x.id && q.active).length })),
    residents: u.map((x) => ({ id: x.id, name: x.name, email: x.email, role: x.role, active: x.active, villa: x.villaId === null ? null : (num.get(x.villaId) ?? null) })),
    // The mobile number is included here only, so an admin can check who is asking.
    signups: everyone.filter((x) => x.pending).sort((a, b) => a.createdAt - b.createdAt).map((x) => ({ id: x.id, name: x.name, email: x.email, mobile: x.mobile, createdAt: x.createdAt, villa: num.get(x.villaId ?? -1) ?? null, residents: u.filter((q) => q.villaId === x.villaId && q.active).length })),
    reports: r.map(({ r: x, b, reporter, reporterVilla }) => ({
      id: x.id, category: x.category, details: x.details, status: x.status, adminNote: x.adminNote, createdAt: x.createdAt, reporter,
      reporterVilla: num.get(reporterVilla ?? -1) ?? null, ownerVilla: num.get(b.ownerVillaId) ?? null, hostVilla: num.get(b.hostVillaId) ?? null, startAt: b.startAt, endAt: b.endAt,
    })),
  };
}
export type AdminData = Awaited<ReturnType<typeof getAdminData>>;

export async function adminDecideSignup(db: DB, actor: Actor, input: { userId: string; approve: boolean }) {
  assertAdmin(actor);
  await mutate(db, async (tx, outbox) => {
    const [user] = await tx.select().from(users).where(and(eq(users.id, input.userId), eq(users.pending, true)));
    if (!user || user.villaId === null) throw new UserError("That sign-up has already been answered.", "NOT_FOUND");
    if (!input.approve) {
      // Someone who was never let in has no other records, so their details can go completely.
      await tx.delete(users).where(eq(users.id, user.id));
      outbox.push({ to: user.email, subject: "Your Caya Parking sign-up", text: "An admin couldn't confirm your sign-up, so the account wasn't created and your details have been deleted. If you live in Caya or Caya II, please check your villa number and sign up again.", link: "/register" });
      return;
    }
    await assertVillaHasRoom(tx, user.villaId);
    await tx.update(users).set({ active: true, pending: false }).where(eq(users.id, user.id));
    outbox.push({ to: user.email, subject: "Welcome to Caya Parking", text: "Your account has been approved. You can now log in with your email and password.", link: "/login" });
  });
}

export async function adminResetLink(db: DB, actor: Actor, userId: string) {
  assertAdmin(actor);
  return resetLinkFor(db, userId);
}

/** Erases a deactivated resident's personal details. Their villa's past bookings keep only the villa numbers. */
export async function adminEraseUser(db: DB, actor: Actor, userId: string) {
  assertAdmin(actor);
  await writeTx(db, async (tx) => {
    const [user] = await tx.select().from(users).where(eq(users.id, userId));
    if (!user || user.pending) throw new UserError("We couldn't find that resident.", "NOT_FOUND");
    if (user.active) throw new UserError("Deactivate this account before deleting its details.");
    await tx.delete(notifications).where(eq(notifications.userId, user.id));
    await tx.update(users).set({ name: "Former resident", email: `${user.id}@deleted.invalid`, mobile: "", passwordHash: "", role: "resident" }).where(eq(users.id, user.id));
  });
}

export async function adminSetActive(db: DB, actor: Actor, input: { userId: string; active: boolean }, now = Date.now()) {
  assertAdmin(actor);
  if (input.userId === actor.id) throw new UserError("You can't deactivate your own account.");
  await mutate(db, async (tx, outbox) => {
    const [user] = await tx.select().from(users).where(eq(users.id, input.userId));
    if (!user || user.pending) throw new UserError("We couldn't find that resident.", "NOT_FOUND");
    if (user.active === input.active) return;
    if (input.active && user.villaId !== null) await assertVillaHasRoom(tx, user.villaId);
    await tx.update(users).set({ active: input.active }).where(eq(users.id, user.id));
    if (input.active) return;
    await tx.delete(sessions).where(eq(sessions.userId, user.id));
    await tx.delete(passwordResets).where(eq(passwordResets.userId, user.id));
    if (user.villaId === null) return;
    const [{ n }] = await tx.select({ n: count() }).from(users).where(and(eq(users.villaId, user.villaId), eq(users.active, true)));
    if (n === 0) await releaseVilla(tx, outbox, user.villaId, now);
  });
}

export async function adminUpdateVilla(db: DB, actor: Actor, input: { id: number; number: number; x: number; y: number; rotation: number; gate: GateId | null }) {
  assertAdmin(actor);
  await writeTx(db, async (tx) => {
    const [villa] = await tx.select().from(villas).where(eq(villas.id, input.id));
    if (!villa) throw new UserError("We couldn't find that villa.", "NOT_FOUND");
    if (input.number !== villa.number) {
      // Two villas labelled the wrong way round is the likely mistake, so a taken number swaps.
      const [other] = await tx.select().from(villas).where(eq(villas.number, input.number));
      await tx.update(villas).set({ number: -villa.id }).where(eq(villas.id, villa.id));
      if (other) await tx.update(villas).set({ number: villa.number }).where(eq(villas.id, other.id));
    }
    await tx.update(villas).set({ number: input.number, x: input.x, y: input.y, rotation: input.rotation, gate: input.gate }).where(eq(villas.id, villa.id));
  });
}

export async function adminResolveReport(db: DB, actor: Actor, input: { id: string; note: string; resolved: boolean }) {
  assertAdmin(actor);
  await db.update(reports).set({ status: input.resolved ? "resolved" : "open", adminNote: input.note }).where(eq(reports.id, input.id));
}
