CREATE SCHEMA "practice";
--> statement-breakpoint
CREATE TABLE "practice"."attempt" (
	"id" serial PRIMARY KEY NOT NULL,
	"session_id" integer,
	"user_id" text NOT NULL,
	"exercise_version_id" integer NOT NULL,
	"idempotency_key" text NOT NULL,
	"answer" jsonb NOT NULL,
	"correct" boolean,
	"time_spent_ms" integer NOT NULL,
	"hints_used" integer DEFAULT 0 NOT NULL,
	"steps_revealed" integer DEFAULT 0 NOT NULL,
	"self_assessment" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "attempt_user_key_uq" UNIQUE("user_id","idempotency_key")
);
--> statement-breakpoint
CREATE TABLE "practice"."session" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"started_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "practice"."attempt" ADD CONSTRAINT "attempt_session_id_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "practice"."session"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "attempt_user_idx" ON "practice"."attempt" USING btree ("user_id","created_at");