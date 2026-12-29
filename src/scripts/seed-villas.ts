import "./env";
import { closeDb, openDb } from "@/db/client";
import { seedVillas } from "@/db/setup";
const db = openDb();
const added = await seedVillas(db).finally(() => closeDb(db));
console.log(added ? `Added ${added} villas.` : "All villas are already loaded. Nothing was changed.");
