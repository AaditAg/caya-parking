import { closeDb, openDb } from "@/db/client";
import { users } from "@/db/schema";
import { migrateDb, seedVillas } from "@/db/setup";
import { hashPassword } from "@/server/accounts";
import { PASSWORD, RESIDENTS } from "./people";

const db = openDb();
await migrateDb(db);
await seedVillas(db);
const passwordHash = await hashPassword(PASSWORD);
await db.insert(users).values(RESIDENTS.map((villa) => ({ id: `e2e-${villa}`, villaId: villa, name: `Neighbour ${villa}`, email: `v${villa}@e2e.test`, mobile: `+97150222${String(villa).padStart(4, "0")}`, passwordHash, tourSeen: true, role: villa === 147 ? ("admin" as const) : ("resident" as const), createdAt: Date.now() })));
await closeDb(db);
