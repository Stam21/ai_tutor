CREATE SCHEMA "progress";
--> statement-breakpoint
CREATE TABLE "progress"."daily_activity" (
	"user_id" text NOT NULL,
	"day" date NOT NULL,
	"ms" integer DEFAULT 0 NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "daily_activity_user_id_day_pk" PRIMARY KEY("user_id","day")
);
--> statement-breakpoint
CREATE TABLE "progress"."item_rating" (
	"exercise_id" integer PRIMARY KEY NOT NULL,
	"elo" double precision DEFAULT 1500 NOT NULL,
	"n" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "progress"."mastery" (
	"user_id" text NOT NULL,
	"objective_id" integer NOT NULL,
	"p_known" double precision NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"correct" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "mastery_user_id_objective_id_pk" PRIMARY KEY("user_id","objective_id")
);
--> statement-breakpoint
CREATE TABLE "progress"."user_badge" (
	"user_id" text NOT NULL,
	"badge" text NOT NULL,
	"earned_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "user_badge_user_id_badge_pk" PRIMARY KEY("user_id","badge")
);
--> statement-breakpoint
CREATE TABLE "progress"."xp_ledger" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"event_id" text NOT NULL,
	"xp" integer NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "xp_ledger_event_uq" UNIQUE("event_id")
);
--> statement-breakpoint
CREATE INDEX "xp_ledger_user_idx" ON "progress"."xp_ledger" USING btree ("user_id","created_at");