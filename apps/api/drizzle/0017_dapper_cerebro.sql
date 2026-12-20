CREATE TABLE "progress"."digest_sent" (
	"parent_id" text NOT NULL,
	"week" text NOT NULL,
	"sent_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "digest_sent_parent_id_week_pk" PRIMARY KEY("parent_id","week")
);
--> statement-breakpoint
CREATE TABLE "marketplace"."deleted_subscription" (
	"id" text PRIMARY KEY NOT NULL
);
--> statement-breakpoint
CREATE INDEX "outbox_type_user_idx" ON "events"."outbox" USING btree ("type",("payload"->>'user_id'),"id");--> statement-breakpoint
CREATE INDEX "outbox_correct_user_idx" ON "events"."outbox" USING btree (("payload"->>'user_id'),"id") WHERE "events"."outbox"."type" = 'exercise_attempted' and "events"."outbox"."payload"->>'correct' = 'true';