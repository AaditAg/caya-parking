import { and, eq, inArray, isNotNull, lt, lte } from "drizzle-orm";
import type { DB } from "@/db/client";
import { bookings, notifications, passwordResets, plates, pledges, rateLimits, requests, sessions, users } from "@/db/schema";
import { DAY, GUEST_LINK_GRACE } from "@/lib/time";

export const PLATE_RETENTION = 7 * DAY;
export const SIGNUP_RETENTION = 30 * DAY;

/** Safe to run at any time, any number of times. Reads already ignore expired rows; this tidies storage. */
export async function runMaintenance(db: DB, now = Date.now()) {
  await db.delete(plates).where(inArray(plates.bookingId, db.select({ id: bookings.id }).from(bookings).where(lt(bookings.endAt, now - PLATE_RETENTION))));
  await db.update(bookings).set({ guestToken: null }).where(and(isNotNull(bookings.guestToken), lt(bookings.endAt, now - GUEST_LINK_GRACE)));
  await db.update(requests).set({ status: "expired" }).where(and(eq(requests.status, "pending"), lte(requests.expiresAt, now)));
  await db.update(pledges).set({ status: "expired" }).where(and(eq(pledges.status, "pending"), lte(pledges.expiresAt, now)));
  await db.delete(sessions).where(lt(sessions.expiresAt, now));
  await db.delete(passwordResets).where(lt(passwordResets.expiresAt, now));
  await db.delete(users).where(and(eq(users.pending, true), lt(users.createdAt, now - SIGNUP_RETENTION)));
  await db.delete(rateLimits).where(lt(rateLimits.resetAt, now));
  await db.delete(notifications).where(lt(notifications.createdAt, now - 90 * DAY));
}

let last = 0;
/** Runs in the background at most every 10 minutes, so no scheduler is strictly needed. */
export async function maybeMaintain(db: DB, now = Date.now()) {
  if (now - last < 600_000) return;
  last = now;
  await runMaintenance(db, now).catch((e: unknown) => console.error("Maintenance failed:", e instanceof Error ? e.message : e));
}
