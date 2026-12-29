import path from "node:path";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { migrate as migratePostgres } from "drizzle-orm/postgres-js/migrator";
import { VILLAS } from "@/data/villas";
import { databaseUrl, isLocal, type DB } from "./client";
import * as schema from "./schema";

export async function migrateDb(db: DB, url = databaseUrl()) {
  const config = { migrationsFolder: path.resolve("drizzle"), migrationsSchema: "caya_migrations" };
  if (isLocal(url)) await migratePglite(db as unknown as PgliteDatabase<typeof schema>, config);
  else await migratePostgres(db as unknown as PostgresJsDatabase<typeof schema>, config);
}

/** Adds any missing villas. Existing rows, including admin corrections, are never touched. */
export async function seedVillas(db: DB): Promise<number> {
  const added = await db
    .insert(schema.villas)
    .values(VILLAS.map((v) => ({ id: v.number, ...v })))
    .onConflictDoNothing({ target: schema.villas.id })
    .returning({ id: schema.villas.id });
  return added.length;
}
