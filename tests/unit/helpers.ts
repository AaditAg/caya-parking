import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll } from "vitest";
import { closeDb, openDb, type DB } from "@/db/client";
import { users } from "@/db/schema";
import { migrateDb, seedVillas } from "@/db/setup";
import { setMailScheduler, type VillaActor } from "@/server/core";
import { fromDubaiInput } from "@/lib/time";

setMailScheduler(() => {});

/** Friday 2 January 2026, noon in Dubai. */
export const NOW = fromDubaiInput("2026-01-02T12:00");
export const on = (start: string, end: string) => ({ start: `2026-01-${start}`, end: `2026-01-${end}` });

/**
 * Embedded Postgres by default. Set TEST_DATABASE_URL to a throwaway Postgres server to run the same
 * tests over real, separate connections; each test file then creates and drops its own database.
 */
const server = process.env.TEST_DATABASE_URL;
let shared: Promise<{ db: DB; url: string }> | undefined;
const extra: DB[] = [];

async function start() {
  if (!server) {
    const db = openDb("pglite:memory");
    await migrateDb(db, "pglite:memory");
    return { db, url: "" };
  }
  const name = `caya_test_${randomUUID().replaceAll("-", "")}`;
  const root = openDb(server);
  await root.execute(sql.raw(`create database ${name}`));
  await closeDb(root);
  const url = Object.assign(new URL(server), { pathname: `/${name}` }).toString();
  const db = openDb(url);
  await migrateDb(db, url);
  return { db, url };
}
/** An empty database with the 247 villas. */
export async function testDb() {
  const { db } = await (shared ??= start());
  await db.execute(sql`truncate caya.villas, caya.users, caya.rate_limits cascade`);
  await seedVillas(db);
  return db;
}
/** A separate connection. The embedded database only has one, so there it queues instead. */
export async function connect(): Promise<DB> {
  const { db, url } = await shared!;
  if (!url) return db;
  const other = openDb(url);
  extra.push(other);
  return other;
}
afterAll(async () => {
  if (!shared) return;
  const { db, url } = await shared;
  await Promise.all([db, ...extra].map(closeDb));
  if (!url) return;
  const root = openDb(server);
  await root.execute(sql.raw(`drop database ${new URL(url).pathname.slice(1)}`));
  await closeDb(root);
}, 30_000);
export async function resident(db: DB, villa: number, name = `Resident ${villa}`): Promise<VillaActor> {
  const user = { id: randomUUID(), villaId: villa, name, email: `${name}-${villa}@test.example`.replace(/ /g, "").toLowerCase(), mobile: `+97150111${String(villa).padStart(4, "0")}`, passwordHash: "x", createdAt: NOW };
  await db.insert(users).values(user);
  return { ...user, role: "resident", muteNeeds: false, emailNeeds: false };
}
