import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

/** The same Postgres code runs on Supabase and, for local work, on Postgres embedded in this process. */
export type DB = PgDatabase<PgQueryResultHKT, typeof schema>;
export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
export type Reader = DB | Tx;

export const LOCAL = "pglite:";
export const databaseUrl = () => process.env.DATABASE_URL || `${LOCAL}./data/pg`;
export const isLocal = (url: string) => url.startsWith(LOCAL);

const closers = new WeakMap<object, () => Promise<void>>();

/** The embedded database's files can only be used by one process at a time; sharing them would corrupt them. */
function lockFolder(folder: string) {
  const file = `${folder}.lock`;
  mkdirSync(path.dirname(folder), { recursive: true });
  let owner = 0;
  try { owner = Number(readFileSync(file, "utf8")); } catch { /* not locked */ }
  if (owner && owner !== process.pid) {
    let running = true;
    try { process.kill(owner, 0); } catch (e) { running = (e as NodeJS.ErrnoException).code === "EPERM"; }
    if (running) throw new Error("The local database is already in use. Stop the running app first, then try again.");
  }
  writeFileSync(file, String(process.pid));
  return () => rmSync(file, { force: true });
}

export function openDb(url = databaseUrl()): DB {
  if (isLocal(url)) {
    const target = url.slice(LOCAL.length);
    const unlock = target === "memory" ? () => {} : lockFolder(path.resolve(target));
    const client = target === "memory" ? new PGlite() : new PGlite(path.resolve(target));
    const db = drizzlePglite(client, { schema });
    closers.set(db, async () => { await client.close(); unlock(); });
    return db;
  }
  if (!/^postgres(ql)?:/.test(url)) throw new Error("DATABASE_URL should start with postgresql:// (copy it from Connect in the Supabase dashboard).");
  const host = new URL(url).hostname;
  const client = postgres(url, {
    // Supabase's transaction pooler does not support prepared statements.
    prepare: false,
    // It also never answers a second query sent before the first has finished, so queries must wait their turn.
    max_pipeline: 1,
    max: 5,
    idle_timeout: 20,
    connect_timeout: 15,
    ssl: ["localhost", "127.0.0.1", ""].includes(host) ? false : "require",
    onnotice: () => {},
  });
  const db = drizzlePostgres(client, { schema });
  closers.set(db, () => client.end({ timeout: 5 }));
  return db;
}
/** Scripts must close their connection or they never exit. */
export const closeDb = async (db: DB) => closers.get(db)?.();

const globalDb = globalThis as unknown as { cayaPg?: DB };
export function getDb(): DB {
  return (globalDb.cayaPg ??= openDb());
}

/** Any fixed number works, as long as every writer uses the same one. */
const WRITE_LOCK = 247_147_100;

/**
 * Runs `fn` in a transaction that first waits its turn for one community-wide write lock, so a
 * capacity check and the write that follows it can never interleave with another writer. In READ
 * COMMITTED, each statement after the lock sees everything earlier writers saved. The lock is
 * released on commit or rollback, which also makes it safe with Supabase's transaction pooler.
 */
export function writeTx<T>(db: DB, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${sql.raw(String(WRITE_LOCK))})`);
    const result = await fn(tx);
    // Saved together with the change itself, so nobody can see the new version before the new data.
    await tx.insert(schema.changes).values({ id: 1, version: 1 }).onConflictDoUpdate({ target: schema.changes.id, set: { version: sql`${schema.changes.version} + 1` } });
    return result;
  }, { isolationLevel: "read committed" });
}
