CREATE SCHEMA "caya";
--> statement-breakpoint
CREATE TABLE "caya"."bookings" (
	"id" text PRIMARY KEY NOT NULL,
	"request_id" text,
	"pledge_id" text,
	"owner_villa_id" integer NOT NULL,
	"owner_user_id" text NOT NULL,
	"host_villa_id" integer NOT NULL,
	"host_user_id" text NOT NULL,
	"spaces" integer NOT NULL,
	"start_at" bigint NOT NULL,
	"end_at" bigint NOT NULL,
	"status" text DEFAULT 'confirmed' NOT NULL,
	"cancelled_by_villa_id" integer,
	"cancel_reason" text,
	"created_at" bigint NOT NULL,
	CONSTRAINT "bookings_spaces" CHECK ("caya"."bookings"."spaces" between 1 and 2),
	CONSTRAINT "bookings_window" CHECK ("caya"."bookings"."end_at" > "caya"."bookings"."start_at" and "caya"."bookings"."end_at" - "caya"."bookings"."start_at" <= 172800000),
	CONSTRAINT "bookings_source" CHECK (num_nonnulls("caya"."bookings"."request_id", "caya"."bookings"."pledge_id") = 1),
	CONSTRAINT "bookings_two_villas" CHECK ("caya"."bookings"."owner_villa_id" <> "caya"."bookings"."host_villa_id")
);
--> statement-breakpoint
ALTER TABLE "caya"."bookings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "caya"."invites" (
	"id" text PRIMARY KEY NOT NULL,
	"code_hash" text NOT NULL,
	"hint" text NOT NULL,
	"villa_id" integer NOT NULL,
	"created_at" bigint NOT NULL,
	"expires_at" bigint NOT NULL,
	"used_at" bigint,
	"used_by" text,
	"revoked_at" bigint,
	CONSTRAINT "invites_code_hash_unique" UNIQUE("code_hash")
);
--> statement-breakpoint
ALTER TABLE "caya"."invites" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "caya"."needs" (
	"id" text PRIMARY KEY NOT NULL,
	"villa_id" integer NOT NULL,
	"user_id" text NOT NULL,
	"spaces" integer NOT NULL,
	"start_at" bigint NOT NULL,
	"end_at" bigint NOT NULL,
	"expires_at" bigint NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"created_at" bigint NOT NULL,
	CONSTRAINT "needs_spaces" CHECK ("caya"."needs"."spaces" between 1 and 20),
	CONSTRAINT "needs_window" CHECK ("caya"."needs"."end_at" > "caya"."needs"."start_at" and "caya"."needs"."end_at" - "caya"."needs"."start_at" <= 172800000)
);
--> statement-breakpoint
ALTER TABLE "caya"."needs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "caya"."notifications" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"type" text NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"link" text NOT NULL,
	"read_at" bigint,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "caya"."notifications" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "caya"."offers" (
	"id" text PRIMARY KEY NOT NULL,
	"villa_id" integer NOT NULL,
	"user_id" text NOT NULL,
	"spaces" integer NOT NULL,
	"start_at" bigint NOT NULL,
	"end_at" bigint NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" bigint NOT NULL,
	CONSTRAINT "offers_spaces" CHECK ("caya"."offers"."spaces" between 1 and 2),
	CONSTRAINT "offers_window" CHECK ("caya"."offers"."end_at" > "caya"."offers"."start_at" and "caya"."offers"."end_at" - "caya"."offers"."start_at" <= 172800000)
);
--> statement-breakpoint
ALTER TABLE "caya"."offers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "caya"."plates" (
	"id" text PRIMARY KEY NOT NULL,
	"booking_id" text NOT NULL,
	"plate" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "caya"."plates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "caya"."pledges" (
	"id" text PRIMARY KEY NOT NULL,
	"need_id" text NOT NULL,
	"villa_id" integer NOT NULL,
	"user_id" text NOT NULL,
	"spaces" integer NOT NULL,
	"start_at" bigint NOT NULL,
	"end_at" bigint NOT NULL,
	"expires_at" bigint NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" bigint NOT NULL,
	CONSTRAINT "pledges_spaces" CHECK ("caya"."pledges"."spaces" between 1 and 2),
	CONSTRAINT "pledges_window" CHECK ("caya"."pledges"."end_at" > "caya"."pledges"."start_at" and "caya"."pledges"."end_at" - "caya"."pledges"."start_at" <= 172800000)
);
--> statement-breakpoint
ALTER TABLE "caya"."pledges" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "caya"."rate_limits" (
	"key" text PRIMARY KEY NOT NULL,
	"count" integer NOT NULL,
	"reset_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "caya"."rate_limits" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "caya"."reports" (
	"id" text PRIMARY KEY NOT NULL,
	"booking_id" text NOT NULL,
	"user_id" text NOT NULL,
	"category" text NOT NULL,
	"details" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"admin_note" text DEFAULT '' NOT NULL,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "caya"."reports" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "caya"."requests" (
	"id" text PRIMARY KEY NOT NULL,
	"offer_id" text NOT NULL,
	"villa_id" integer NOT NULL,
	"user_id" text NOT NULL,
	"spaces" integer NOT NULL,
	"start_at" bigint NOT NULL,
	"end_at" bigint NOT NULL,
	"expires_at" bigint NOT NULL,
	"message" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" bigint NOT NULL,
	CONSTRAINT "requests_spaces" CHECK ("caya"."requests"."spaces" between 1 and 2),
	CONSTRAINT "requests_window" CHECK ("caya"."requests"."end_at" > "caya"."requests"."start_at" and "caya"."requests"."end_at" - "caya"."requests"."start_at" <= 172800000)
);
--> statement-breakpoint
ALTER TABLE "caya"."requests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "caya"."sessions" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"expires_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "caya"."sessions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "caya"."users" (
	"id" text PRIMARY KEY NOT NULL,
	"villa_id" integer,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"mobile" text NOT NULL,
	"password_hash" text NOT NULL,
	"role" text DEFAULT 'resident' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"mute_needs" boolean DEFAULT false NOT NULL,
	"created_at" bigint NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "caya"."users" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "caya"."villas" (
	"id" integer PRIMARY KEY NOT NULL,
	"number" integer NOT NULL,
	"phase" text NOT NULL,
	"cluster" text NOT NULL,
	"x" double precision NOT NULL,
	"y" double precision NOT NULL,
	"rotation" double precision NOT NULL,
	"frontage" double precision NOT NULL,
	"rear" double precision NOT NULL,
	"depth" double precision NOT NULL,
	"gate" text,
	CONSTRAINT "villas_number_unique" UNIQUE("number")
);
--> statement-breakpoint
ALTER TABLE "caya"."villas" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "caya"."bookings" ADD CONSTRAINT "bookings_request_id_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "caya"."requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "caya"."bookings" ADD CONSTRAINT "bookings_pledge_id_pledges_id_fk" FOREIGN KEY ("pledge_id") REFERENCES "caya"."pledges"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "caya"."bookings" ADD CONSTRAINT "bookings_owner_villa_id_villas_id_fk" FOREIGN KEY ("owner_villa_id") REFERENCES "caya"."villas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "caya"."bookings" ADD CONSTRAINT "bookings_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "caya"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "caya"."bookings" ADD CONSTRAINT "bookings_host_villa_id_villas_id_fk" FOREIGN KEY ("host_villa_id") REFERENCES "caya"."villas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "caya"."bookings" ADD CONSTRAINT "bookings_host_user_id_users_id_fk" FOREIGN KEY ("host_user_id") REFERENCES "caya"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "caya"."invites" ADD CONSTRAINT "invites_villa_id_villas_id_fk" FOREIGN KEY ("villa_id") REFERENCES "caya"."villas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "caya"."needs" ADD CONSTRAINT "needs_villa_id_villas_id_fk" FOREIGN KEY ("villa_id") REFERENCES "caya"."villas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "caya"."needs" ADD CONSTRAINT "needs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "caya"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "caya"."notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "caya"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "caya"."offers" ADD CONSTRAINT "offers_villa_id_villas_id_fk" FOREIGN KEY ("villa_id") REFERENCES "caya"."villas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "caya"."offers" ADD CONSTRAINT "offers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "caya"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "caya"."plates" ADD CONSTRAINT "plates_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "caya"."bookings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "caya"."pledges" ADD CONSTRAINT "pledges_need_id_needs_id_fk" FOREIGN KEY ("need_id") REFERENCES "caya"."needs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "caya"."pledges" ADD CONSTRAINT "pledges_villa_id_villas_id_fk" FOREIGN KEY ("villa_id") REFERENCES "caya"."villas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "caya"."pledges" ADD CONSTRAINT "pledges_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "caya"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "caya"."reports" ADD CONSTRAINT "reports_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "caya"."bookings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "caya"."reports" ADD CONSTRAINT "reports_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "caya"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "caya"."requests" ADD CONSTRAINT "requests_offer_id_offers_id_fk" FOREIGN KEY ("offer_id") REFERENCES "caya"."offers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "caya"."requests" ADD CONSTRAINT "requests_villa_id_villas_id_fk" FOREIGN KEY ("villa_id") REFERENCES "caya"."villas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "caya"."requests" ADD CONSTRAINT "requests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "caya"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "caya"."sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "caya"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "caya"."users" ADD CONSTRAINT "users_villa_id_villas_id_fk" FOREIGN KEY ("villa_id") REFERENCES "caya"."villas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "bookings_request" ON "caya"."bookings" USING btree ("request_id");--> statement-breakpoint
CREATE UNIQUE INDEX "bookings_pledge" ON "caya"."bookings" USING btree ("pledge_id");--> statement-breakpoint
CREATE INDEX "bookings_owner" ON "caya"."bookings" USING btree ("owner_villa_id","end_at");--> statement-breakpoint
CREATE INDEX "bookings_host" ON "caya"."bookings" USING btree ("host_villa_id","end_at");--> statement-breakpoint
CREATE INDEX "needs_villa" ON "caya"."needs" USING btree ("villa_id");--> statement-breakpoint
CREATE INDEX "needs_end" ON "caya"."needs" USING btree ("end_at");--> statement-breakpoint
CREATE INDEX "notifications_user" ON "caya"."notifications" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "offers_villa" ON "caya"."offers" USING btree ("villa_id","end_at");--> statement-breakpoint
CREATE INDEX "offers_end" ON "caya"."offers" USING btree ("end_at");--> statement-breakpoint
CREATE INDEX "plates_booking" ON "caya"."plates" USING btree ("booking_id");--> statement-breakpoint
CREATE INDEX "pledges_need" ON "caya"."pledges" USING btree ("need_id");--> statement-breakpoint
CREATE INDEX "pledges_villa" ON "caya"."pledges" USING btree ("villa_id","end_at");--> statement-breakpoint
CREATE INDEX "requests_offer" ON "caya"."requests" USING btree ("offer_id");--> statement-breakpoint
CREATE INDEX "requests_villa" ON "caya"."requests" USING btree ("villa_id");--> statement-breakpoint
CREATE INDEX "sessions_user" ON "caya"."sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "users_villa" ON "caya"."users" USING btree ("villa_id");