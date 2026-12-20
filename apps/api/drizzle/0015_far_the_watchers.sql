CREATE TABLE "marketplace"."stripe_event" (
	"id" text PRIMARY KEY NOT NULL,
	"received_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "marketplace"."stripe_subscription" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL
);
