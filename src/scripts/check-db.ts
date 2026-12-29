import "./env";
import { count } from "drizzle-orm";
import { closeDb, openDb } from "@/db/client";
import { villas } from "@/db/schema";

const db = openDb();
try {
  const [{ n }] = await db.select({ n: count() }).from(villas);
  console.log(`Connected. The database has ${n} villas.`);
} catch (error) {
  const cause = (error as { cause?: { code?: string; message?: string } }).cause;
  console.error(cause?.code === "28P01" ? "Supabase refused the password in that address." : `Could not connect: ${cause?.message ?? (error as Error).message}`);
  process.exitCode = 1;
} finally {
  await closeDb(db);
}
