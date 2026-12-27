CREATE TABLE "progress"."invite" (
	"user_id" text PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	CONSTRAINT "invite_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "progress"."referral" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"inviter_id" text NOT NULL,
	"rewarded_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "referral_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
CREATE INDEX "referral_inviter_idx" ON "progress"."referral" USING btree ("inviter_id");