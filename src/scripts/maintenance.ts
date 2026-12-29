import "./env";
import { closeDb, openDb } from "@/db/client";
import { runMaintenance } from "@/server/maintenance";
const db = openDb();
try { await runMaintenance(db); } finally { await closeDb(db); }
console.log("Maintenance finished.");
