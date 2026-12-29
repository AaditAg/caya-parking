ALTER TABLE "caya"."needs" ADD COLUMN "target_villa_id" integer;--> statement-breakpoint
ALTER TABLE "caya"."users" ADD COLUMN "email_needs" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "caya"."needs" ADD CONSTRAINT "needs_target_villa_id_villas_id_fk" FOREIGN KEY ("target_villa_id") REFERENCES "caya"."villas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "needs_target" ON "caya"."needs" USING btree ("target_villa_id");