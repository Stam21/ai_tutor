CREATE TABLE "community"."outside_prefs" (
	"user_id" text PRIMARY KEY NOT NULL,
	"push" text[] NOT NULL,
	"email" text[] NOT NULL,
	"quiet_from" integer NOT NULL,
	"quiet_to" integer NOT NULL,
	"emailed_at" timestamp,
	"saved_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "community"."push_device" (
	"endpoint" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"keys" jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "community"."notification" ADD COLUMN "outside_at" timestamp;--> statement-breakpoint
CREATE INDEX "push_device_user_idx" ON "community"."push_device" USING btree ("user_id");