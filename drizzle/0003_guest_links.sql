ALTER TABLE "caya"."bookings" ADD COLUMN "guest_token" text;--> statement-breakpoint
ALTER TABLE "caya"."bookings" ADD CONSTRAINT "bookings_guest_token_unique" UNIQUE("guest_token");