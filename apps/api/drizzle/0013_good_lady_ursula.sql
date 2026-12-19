CREATE SCHEMA "marketplace";
--> statement-breakpoint
CREATE TABLE "marketplace"."daily_usage" (
	"user_id" text NOT NULL,
	"day" date NOT NULL,
	"checks" integer DEFAULT 0 NOT NULL,
	"full_solutions" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "daily_usage_user_id_day_pk" PRIMARY KEY("user_id","day")
);
--> statement-breakpoint
CREATE TABLE "marketplace"."entitlement" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"plan" text NOT NULL,
	"valid_until" timestamp NOT NULL
);
