import "./env";
import { closeDb, databaseUrl, openDb } from "@/db/client";
import { migrateDb, seedVillas } from "@/db/setup";
import { UserError } from "@/server/core";
import { assertDemoAllowed, DEMO_PASSWORD, seedDemo } from "@/server/demo";

try {
  assertDemoAllowed(databaseUrl());
  const db = openDb();
  const made = await (async () => { await migrateDb(db); await seedVillas(db); return seedDemo(db); })().finally(() => closeDb(db));
  console.log(`Demo data added: ${made.people} residents, ${made.bookings} bookings.`);
  console.log(`Log in as host@demo.caya, owner@demo.caya or admin@demo.caya with the password ${DEMO_PASSWORD}`);
} catch (error) {
  console.error(error instanceof UserError || error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
