CREATE TABLE "caya"."changes" (
	"id" integer PRIMARY KEY NOT NULL,
	"version" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "caya"."changes" ENABLE ROW LEVEL SECURITY;