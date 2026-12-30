import { sql } from "drizzle-orm";
import { bigint, boolean, check, doublePrecision, index, integer, pgSchema, text, uniqueIndex, type AnyPgColumn } from "drizzle-orm/pg-core";

/**
 * Everything lives in its own schema, which Supabase's public API does not expose. Row level
 * security is also on with no policies, so only the app's server connection can read anything.
 */
export const caya = pgSchema("caya");

/** All timestamps are UTC epoch milliseconds. */
const at = (name: string) => bigint(name, { mode: "number" });

/** The app checks these first with friendlier messages. The database is the backstop. */
const slotChecks = (name: string, t: { spaces: AnyPgColumn; startAt: AnyPgColumn; endAt: AnyPgColumn }, max: number) => [
  check(`${name}_spaces`, sql`${t.spaces} between 1 and ${sql.raw(String(max))}`),
  check(`${name}_window`, sql`${t.endAt} > ${t.startAt} and ${t.endAt} - ${t.startAt} <= 172800000`),
];

export const villas = caya.table("villas", {
  /** Stable seed key. Never changes, even if an admin corrects the number. */
  id: integer("id").primaryKey(),
  number: integer("number").notNull().unique(),
  phase: text("phase", { enum: ["caya", "caya2"] }).notNull(),
  cluster: text("cluster").notNull(),
  x: doublePrecision("x").notNull(),
  y: doublePrecision("y").notNull(),
  rotation: doublePrecision("rotation").notNull(),
  frontage: doublePrecision("frontage").notNull(),
  rear: doublePrecision("rear").notNull(),
  depth: doublePrecision("depth").notNull(),
  /** Admin correction for which gate guests should use. Null = nearest by road. */
  gate: text("gate", { enum: ["caya", "caya2"] }),
}).enableRLS();

export const users = caya.table(
  "users",
  {
    id: text("id").primaryKey(),
    villaId: integer("villa_id").references(() => villas.id),
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    mobile: text("mobile").notNull(),
    passwordHash: text("password_hash").notNull(),
    role: text("role", { enum: ["resident", "admin"] }).notNull().default("resident"),
    active: boolean("active").notNull().default(true),
    /** Signed up but not yet approved by an admin. Always inactive, so every access check already refuses them. */
    pending: boolean("pending").notNull().default(false),
    /** No longer used: everyone always sees open posts in the app. */
    muteNeeds: boolean("mute_needs").notNull().default(false),
    /** Emails about open posts are opt-in. Anything sent to this villa directly is always emailed. */
    emailNeeds: boolean("email_needs").notNull().default(false),
    /** Unused since the welcome tour was removed. */
    tourSeen: boolean("tour_seen").notNull().default(false),
    createdAt: at("created_at").notNull(),
  },
  (t) => [index("users_villa").on(t.villaId), check("users_pending_inactive", sql`not (${t.pending} and ${t.active})`)],
).enableRLS();

export const sessions = caya.table(
  "sessions",
  {
    tokenHash: text("token_hash").primaryKey(),
    userId: text("user_id").notNull().references(() => users.id),
    expiresAt: at("expires_at").notNull(),
  },
  (t) => [index("sessions_user").on(t.userId)],
).enableRLS();

/** Only a hash of the token is stored. Links work once, for a short time. */
export const passwordResets = caya.table(
  "password_resets",
  {
    tokenHash: text("token_hash").primaryKey(),
    userId: text("user_id").notNull().references(() => users.id),
    expiresAt: at("expires_at").notNull(),
  },
  (t) => [index("password_resets_user").on(t.userId)],
).enableRLS();

/** One row that goes up by one with every change, so open pages can cheaply ask whether anything is new. */
export const changes = caya.table("changes", { id: integer("id").primaryKey(), version: bigint("version", { mode: "number" }).notNull() }).enableRLS();

export const rateLimits = caya.table("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  resetAt: at("reset_at").notNull(),
}).enableRLS();

export const offers = caya.table(
  "offers",
  {
    id: text("id").primaryKey(),
    villaId: integer("villa_id").notNull().references(() => villas.id),
    userId: text("user_id").notNull().references(() => users.id),
    spaces: integer("spaces").notNull(),
    startAt: at("start_at").notNull(),
    endAt: at("end_at").notNull(),
    note: text("note").notNull().default(""),
    status: text("status", { enum: ["active", "withdrawn"] }).notNull().default("active"),
    createdAt: at("created_at").notNull(),
  },
  (t) => [index("offers_villa").on(t.villaId, t.endAt), index("offers_end").on(t.endAt), ...slotChecks("offers", t, 2)],
).enableRLS();

export const requests = caya.table(
  "requests",
  {
    id: text("id").primaryKey(),
    offerId: text("offer_id").notNull().references(() => offers.id),
    villaId: integer("villa_id").notNull().references(() => villas.id),
    userId: text("user_id").notNull().references(() => users.id),
    spaces: integer("spaces").notNull(),
    startAt: at("start_at").notNull(),
    endAt: at("end_at").notNull(),
    expiresAt: at("expires_at").notNull(),
    message: text("message").notNull().default(""),
    status: text("status", { enum: ["pending", "approved", "declined", "cancelled", "expired"] }).notNull().default("pending"),
    createdAt: at("created_at").notNull(),
  },
  (t) => [index("requests_offer").on(t.offerId), index("requests_villa").on(t.villaId), ...slotChecks("requests", t, 2)],
).enableRLS();

export const needs = caya.table(
  "needs",
  {
    id: text("id").primaryKey(),
    villaId: integer("villa_id").notNull().references(() => villas.id),
    userId: text("user_id").notNull().references(() => users.id),
    spaces: integer("spaces").notNull(),
    startAt: at("start_at").notNull(),
    endAt: at("end_at").notNull(),
    expiresAt: at("expires_at").notNull(),
    note: text("note").notNull().default(""),
    /** Set when one villa is asked privately. Null means the whole community can see the post. */
    targetVillaId: integer("target_villa_id").references(() => villas.id),
    status: text("status", { enum: ["open", "cancelled", "accepted", "declined"] }).notNull().default("open"),
    createdAt: at("created_at").notNull(),
  },
  (t) => [index("needs_villa").on(t.villaId), index("needs_end").on(t.endAt), index("needs_target").on(t.targetVillaId), ...slotChecks("needs", t, 20)],
).enableRLS();

export const pledges = caya.table(
  "pledges",
  {
    id: text("id").primaryKey(),
    needId: text("need_id").notNull().references(() => needs.id),
    villaId: integer("villa_id").notNull().references(() => villas.id),
    userId: text("user_id").notNull().references(() => users.id),
    spaces: integer("spaces").notNull(),
    /** Copied from the need so capacity checks read one table. */
    startAt: at("start_at").notNull(),
    endAt: at("end_at").notNull(),
    expiresAt: at("expires_at").notNull(),
    status: text("status", { enum: ["pending", "accepted", "declined", "cancelled", "expired"] }).notNull().default("pending"),
    createdAt: at("created_at").notNull(),
  },
  (t) => [index("pledges_need").on(t.needId), index("pledges_villa").on(t.villaId, t.endAt), ...slotChecks("pledges", t, 2)],
).enableRLS();

export const bookings = caya.table(
  "bookings",
  {
    id: text("id").primaryKey(),
    requestId: text("request_id").references(() => requests.id),
    pledgeId: text("pledge_id").references(() => pledges.id),
    ownerVillaId: integer("owner_villa_id").notNull().references(() => villas.id),
    ownerUserId: text("owner_user_id").notNull().references(() => users.id),
    hostVillaId: integer("host_villa_id").notNull().references(() => villas.id),
    hostUserId: text("host_user_id").notNull().references(() => users.id),
    spaces: integer("spaces").notNull(),
    startAt: at("start_at").notNull(),
    endAt: at("end_at").notNull(),
    status: text("status", { enum: ["confirmed", "cancelled"] }).notNull().default("confirmed"),
    cancelledByVillaId: integer("cancelled_by_villa_id"),
    cancelReason: text("cancel_reason"),
    /** Opens the view-only directions page for guests. Null until the host makes a link, and again once it ends. */
    guestToken: text("guest_token").unique(),
    createdAt: at("created_at").notNull(),
  },
  (t) => [
    uniqueIndex("bookings_request").on(t.requestId),
    uniqueIndex("bookings_pledge").on(t.pledgeId),
    index("bookings_owner").on(t.ownerVillaId, t.endAt),
    index("bookings_host").on(t.hostVillaId, t.endAt),
    ...slotChecks("bookings", t, 2),
    check("bookings_source", sql`num_nonnulls(${t.requestId}, ${t.pledgeId}) = 1`),
    check("bookings_two_villas", sql`${t.ownerVillaId} <> ${t.hostVillaId}`),
  ],
).enableRLS();

export const plates = caya.table(
  "plates",
  {
    id: text("id").primaryKey(),
    bookingId: text("booking_id").notNull().references(() => bookings.id),
    plate: text("plate").notNull(),
  },
  (t) => [index("plates_booking").on(t.bookingId)],
).enableRLS();

export const notifications = caya.table(
  "notifications",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull().references(() => users.id),
    type: text("type").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    link: text("link").notNull(),
    readAt: at("read_at"),
    createdAt: at("created_at").notNull(),
  },
  (t) => [index("notifications_user").on(t.userId, t.createdAt)],
).enableRLS();

export const reports = caya.table("reports", {
  id: text("id").primaryKey(),
  bookingId: text("booking_id").notNull().references(() => bookings.id),
  userId: text("user_id").notNull().references(() => users.id),
  category: text("category").notNull(),
  details: text("details").notNull(),
  status: text("status", { enum: ["open", "resolved"] }).notNull().default("open"),
  adminNote: text("admin_note").notNull().default(""),
  createdAt: at("created_at").notNull(),
}).enableRLS();
