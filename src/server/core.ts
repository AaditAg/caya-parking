import { randomBytes, randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { writeTx, type DB, type Reader, type Tx } from "@/db/client";
import { notifications, users, villas } from "@/db/schema";
import { getMailer, type Mail } from "./email";

/** An error whose message is safe and helpful to show to the person using the app. */
export class UserError extends Error {
  constructor(message: string, readonly code: string = "INVALID") {
    super(message);
  }
}

export interface Actor {
  id: string;
  name: string;
  email: string;
  mobile: string;
  role: "resident" | "admin";
  villaId: number | null;
  muteNeeds: boolean;
  emailNeeds: boolean;
}
export type VillaActor = Actor & { villaId: number };

export function requireVilla(actor: Actor): VillaActor {
  if (actor.villaId === null) throw new UserError("Your account isn't linked to a villa, so you can't share or request parking.");
  return actor as VillaActor;
}

export const newId = () => randomUUID();
export const newToken = () => randomBytes(32).toString("base64url");

export interface Note { type: string; title: string; body: string; link: string }
export type Outbox = Mail[];

let schedule = (job: () => Promise<void>): void => void job();
/** Lets the web layer keep the server alive until emails are sent (see actions.ts). */
export function setMailScheduler(fn: typeof schedule) {
  schedule = fn;
}

/** A write transaction whose emails are only sent once it has committed. */
export async function mutate<T>(db: DB, fn: (tx: Tx, outbox: Outbox) => Promise<T>): Promise<T> {
  let outbox: Outbox = [];
  const result = await writeTx(db, (tx) => {
    outbox = [];
    return fn(tx, outbox);
  });
  if (outbox.length) {
    const mails = outbox;
    schedule(async () => {
      const mailer = getMailer();
      for (const mail of mails) await mailer.send(mail).catch((e: unknown) => console.error("Email failed:", e instanceof Error ? e.message : e));
    });
  }
  return result;
}

async function insertNotes(tx: Tx, userIds: string[], note: Note, now: number) {
  for (let i = 0; i < userIds.length; i += 100) {
    await tx.insert(notifications).values(userIds.slice(i, i + 100).map((userId) => ({ id: newId(), userId, ...note, createdAt: now })));
  }
}

/** Tells everyone at a villa, in the app and by email. */
export async function notifyVilla(tx: Tx, outbox: Outbox, villaId: number, note: Note, now: number) {
  const people = await tx.select({ id: users.id, email: users.email }).from(users).where(and(eq(users.villaId, villaId), eq(users.active, true)));
  await insertNotes(tx, people.map((p) => p.id), note, now);
  for (const p of people) outbox.push({ to: p.email, subject: note.title, text: note.body, link: note.link });
}

/** Tells every admin, in the app and by email. */
export async function notifyAdmins(tx: Tx, outbox: Outbox, note: Note, now: number) {
  const people = await tx.select({ id: users.id, email: users.email }).from(users).where(and(eq(users.role, "admin"), eq(users.active, true)));
  await insertNotes(tx, people.map((p) => p.id), note, now);
  for (const p of people) outbox.push({ to: p.email, subject: note.title, text: note.body, link: note.link });
}

/** Open posts go to everyone in the app, but are emailed only to people who asked for that. */
export async function notifyCommunity(tx: Tx, outbox: Outbox, exceptVillaId: number, note: Note, now: number) {
  const people = await tx.select({ id: users.id, villaId: users.villaId, email: users.email, emailNeeds: users.emailNeeds }).from(users).where(and(eq(users.active, true), eq(users.muteNeeds, false)));
  const others = people.filter((p) => p.villaId !== null && p.villaId !== exceptVillaId);
  await insertNotes(tx, others.map((p) => p.id), note, now);
  const emails = others.filter((p) => p.emailNeeds).map((p) => p.email);
  // One message with everyone in bcc: quick to send, and nobody sees anyone else's address.
  for (let i = 0; i < emails.length; i += 90) {
    outbox.push({ to: "", bcc: emails.slice(i, i + 90), subject: note.title, text: `${note.body}\n\nYou chose to get these emails. You can turn them off on the Notifications page.`, link: note.link });
  }
}

export async function villaNumbers(db: Reader, ids: number[]): Promise<Map<number, number>> {
  if (!ids.length) return new Map();
  const rows = await db.select({ id: villas.id, number: villas.number }).from(villas).where(inArray(villas.id, [...new Set(ids)]));
  return new Map(rows.map((r) => [r.id, r.number]));
}
export async function villaNumber(db: Reader, id: number): Promise<number> {
  return (await villaNumbers(db, [id])).get(id) ?? id;
}
export const plural = (n: number, word = "space") => `${n} ${word}${n === 1 ? "" : "s"}`;
