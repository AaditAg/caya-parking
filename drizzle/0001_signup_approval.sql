CREATE TABLE "caya"."password_resets" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"expires_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "caya"."password_resets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "caya"."users" ADD COLUMN "pending" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "caya"."password_resets" ADD CONSTRAINT "password_resets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "caya"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "password_resets_user" ON "caya"."password_resets" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "caya"."users" ADD CONSTRAINT "users_pending_inactive" CHECK (not ("caya"."users"."pending" and "caya"."users"."active"));