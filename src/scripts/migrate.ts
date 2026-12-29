import "./env";
import { closeDb, openDb } from "@/db/client";
import { migrateDb } from "@/db/setup";
const db = openDb();
try { await migrateDb(db); } finally { await closeDb(db); }
console.log("Database is up to date.");
