import { createHash } from "node:crypto";
import { hash, verify } from "@node-rs/argon2";
import { and, count, eq, gt, ne, sql } from "drizzle-orm";
import { writeTx, type DB, type Tx } from "@/db/client";
import { passwordResets, rateLimits, sessions, users, villas } from "@/db/schema";
import { DAY, HOUR, MINUTE } from "@/lib/time";
import { mutate, newId, newToken, notifyAdmins, UserError, type Actor } from "./core";
import { canEmail } from "./email";

export const SESSION_DAYS = 30;
export const RESET_LIFE = HOUR;
export const MAX_RESIDENTS = 4;

export const sha = (value: string) => createHash("sha256").update(value).digest("hex");
// Argon2id with the OWASP-recommended minimum cost.
export const hashPassword = (password: string) => hash(password, { memoryCost: 19456, timeCost: 2, parallelism: 1 });

/** Counts an attempt and throws once the limit is passed. Stored in the database so it holds across servers. */
export async function rateLimit(db: DB, bucket: string, limit: number, windowMs: number, now = Date.now()) {
  const key = sha(bucket);
  const [row] = await db
    .insert(rateLimits)
    .values({ key, count: 1, resetAt: now + windowMs })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`case when ${rateLimits.resetAt} <= ${now} then 1 else ${rateLimits.count} + 1 end`,
        resetAt: sql`case when ${rateLimits.resetAt} <= ${now} then ${now + windowMs} else ${rateLimits.resetAt} end`,
      },
    })
    .returning();
  if (row.count > limit) {
    const minutes = Math.max(1, Math.ceil((row.resetAt - now) / MINUTE));
    throw new UserError(`Too many attempts. Please try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`, "RATE_LIMIT");
  }
}

async function startSession(db: DB | Tx, userId: string, now: number) {
  const token = newToken();
  const expiresAt = now + SESSION_DAYS * DAY;
  await db.insert(sessions).values({ tokenHash: sha(token), userId, expiresAt });
  return { token, expiresAt };
}

let decoyHash: Promise<string> | undefined;

export async function login(db: DB, input: { email: string; password: string }, ip: string, now = Date.now()) {
  await rateLimit(db, `login-ip:${ip}`, 40, 15 * MINUTE, now);
  await rateLimit(db, `login-email:${input.email}`, 8, 15 * MINUTE, now);
  const [user] = await db.select().from(users).where(eq(users.email, input.email));
  // Always verify something, so response time does not reveal which emails exist.
  const ok = await verify(user?.passwordHash ?? (await (decoyHash ??= hashPassword(newToken()))), input.password);
  if (user?.pending && ok) throw new UserError("Your account is waiting for an admin to approve it. Please try again later.", "PENDING");
  if (!user || !ok || !user.active) throw new UserError("That email and password don't match. Please try again.");
  await db.delete(rateLimits).where(eq(rateLimits.key, sha(`login-email:${input.email}`)));
  return startSession(db, user.id, now);
}

export async function sessionActor(db: DB, token: string | undefined, now = Date.now()): Promise<Actor | null> {
  if (!token) return null;
  const [row] = await db
    .select({ id: users.id, name: users.name, email: users.email, mobile: users.mobile, role: users.role, villaId: users.villaId, muteNeeds: users.muteNeeds, emailNeeds: users.emailNeeds })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, sha(token)), gt(sessions.expiresAt, now), eq(users.active, true)));
  return row ?? null;
}

export const endSession = (db: DB, token: string) => db.delete(sessions).where(eq(sessions.tokenHash, sha(token)));

export async function assertVillaHasRoom(tx: Tx, villaId: number) {
  const [{ n }] = await tx.select({ n: count() }).from(users).where(and(eq(users.villaId, villaId), eq(users.active, true)));
  if (n >= MAX_RESIDENTS) throw new UserError(`This villa already has ${MAX_RESIDENTS} residents registered. Ask an admin for help.`);
}

/** Creates an account that can't do anything until an admin approves it. */
export async function register(
  db: DB,
  input: { villa: number; name: string; email: string; mobile: string; password: string; emailNeeds?: boolean },
  ip: string,
  now = Date.now(),
) {
  await rateLimit(db, `signup-ip:${ip}`, 10, HOUR, now);
  const passwordHash = await hashPassword(input.password);
  await mutate(db, async (tx, outbox) => {
    const [villa] = await tx.select({ id: villas.id }).from(villas).where(eq(villas.number, input.villa));
    if (!villa) throw new UserError(`There's no villa ${input.villa} in Caya or Caya II. Please check the number.`);
    const [taken] = await tx.select({ id: users.id }).from(users).where(eq(users.email, input.email));
    if (taken) throw new UserError("There's already an account with that email. Try logging in instead.");
    await tx.insert(users).values({ id: newId(), villaId: villa.id, name: input.name, email: input.email, mobile: input.mobile, passwordHash, active: false, pending: true, emailNeeds: input.emailNeeds ?? false, createdAt: now });
    await notifyAdmins(tx, outbox, { type: "signup", title: `Someone from villa ${input.villa} would like to join`, body: "Check that they live there, then approve or decline them in Admin.", link: "/admin" }, now);
  });
}

async function newReset(tx: Tx, userId: string, now: number) {
  const token = newToken();
  await tx.delete(passwordResets).where(eq(passwordResets.userId, userId));
  await tx.insert(passwordResets).values({ tokenHash: sha(token), userId, expiresAt: now + RESET_LIFE });
  // After the #, so the token never reaches server logs.
  return `/reset#${token}`;
}

/** Behaves the same whether or not the email has an account. */
export async function requestReset(db: DB, email: string, ip: string, now = Date.now()) {
  if (!canEmail()) throw new UserError("Reset emails aren't switched on yet. Please ask an admin for a reset link.");
  await rateLimit(db, `reset-ip:${ip}`, 10, HOUR, now);
  await rateLimit(db, `reset-email:${email}`, 3, HOUR, now);
  await mutate(db, async (tx, outbox) => {
    const [user] = await tx.select({ id: users.id }).from(users).where(and(eq(users.email, email), eq(users.active, true)));
    if (!user) return;
    outbox.push({ to: email, subject: "Reset your Caya Parking password", text: "Choose a new password with the button below. The link works once, for one hour.\n\nIf you didn't ask for this, you can ignore this email.", link: await newReset(tx, user.id, now) });
  });
}

/** For an admin to pass on when email isn't an option. */
export async function resetLinkFor(db: DB, userId: string, now = Date.now()) {
  return writeTx(db, async (tx) => {
    const [user] = await tx.select({ role: users.role }).from(users).where(and(eq(users.id, userId), eq(users.active, true)));
    if (!user) throw new UserError("We couldn't find that resident.", "NOT_FOUND");
    if (user.role === "admin") throw new UserError("Admins need to reset their own password.");
    return newReset(tx, userId, now);
  });
}

/** Choosing a new password signs out every device. */
export async function resetPassword(db: DB, input: { token: string; password: string }, ip: string, now = Date.now()) {
  await rateLimit(db, `reset-use-ip:${ip}`, 15, 15 * MINUTE, now);
  const passwordHash = await hashPassword(input.password);
  await writeTx(db, async (tx) => {
    const [row] = await tx.select({ id: users.id, email: users.email }).from(passwordResets).innerJoin(users, eq(users.id, passwordResets.userId))
      .where(and(eq(passwordResets.tokenHash, sha(input.token)), gt(passwordResets.expiresAt, now), eq(users.active, true)));
    if (!row) throw new UserError("This link has expired or was already used. Please ask for a new one.");
    await tx.update(users).set({ passwordHash }).where(eq(users.id, row.id));
    await tx.delete(passwordResets).where(eq(passwordResets.userId, row.id));
    await tx.delete(sessions).where(eq(sessions.userId, row.id));
    await tx.delete(rateLimits).where(eq(rateLimits.key, sha(`login-email:${row.email}`)));
  });
}

export async function createAdmin(db: DB, input: { name: string; email: string; mobile: string; password: string; villaNumber?: number }, now = Date.now()) {
  const passwordHash = await hashPassword(input.password);
  await writeTx(db, async (tx) => {
    const [taken] = await tx.select({ id: users.id }).from(users).where(eq(users.email, input.email));
    if (taken) throw new UserError("There's already an account with that email.");
    let villaId: number | null = null;
    if (input.villaNumber) {
      const [villa] = await tx.select({ id: villas.id }).from(villas).where(eq(villas.number, input.villaNumber));
      if (!villa) throw new UserError(`Villa ${input.villaNumber} doesn't exist. Load the villas first.`);
      await assertVillaHasRoom(tx, villa.id);
      villaId = villa.id;
    }
    await tx.insert(users).values({ id: newId(), villaId, name: input.name, email: input.email, mobile: input.mobile, passwordHash, role: "admin", createdAt: now });
  });
}

export const updateProfile = (db: DB, actor: Actor, input: { name: string; mobile: string }) =>
  db.update(users).set({ name: input.name, mobile: input.mobile }).where(eq(users.id, actor.id));

export const setMuteNeeds = (db: DB, actor: Actor, mute: boolean) => db.update(users).set({ muteNeeds: mute }).where(eq(users.id, actor.id));

export const setEmailNeeds = (db: DB, actor: Actor, on: boolean) => db.update(users).set({ emailNeeds: on }).where(eq(users.id, actor.id));

/** Changing the password signs out every other device. */
export async function changePassword(db: DB, actor: Actor, input: { current: string; next: string }, token: string) {
  await rateLimit(db, `password:${actor.id}`, 8, 15 * MINUTE);
  const [user] = await db.select().from(users).where(eq(users.id, actor.id));
  if (!user || !(await verify(user.passwordHash, input.current))) throw new UserError("Your current password isn't right.");
  const passwordHash = await hashPassword(input.next);
  await writeTx(db, async (tx) => {
    await tx.update(users).set({ passwordHash }).where(eq(users.id, actor.id));
    await tx.delete(sessions).where(and(eq(sessions.userId, actor.id), ne(sessions.tokenHash, sha(token))));
  });
}
