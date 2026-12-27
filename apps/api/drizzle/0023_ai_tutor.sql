CREATE SCHEMA "tutor";
--> statement-breakpoint
CREATE TABLE "tutor"."explanation" (
	"id" serial PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"kind" text NOT NULL,
	"exercise_version_id" integer NOT NULL,
	"user_id" text,
	"text" text NOT NULL,
	"model" text NOT NULL,
	"tokens_in" integer NOT NULL,
	"tokens_out" integer NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "explanation_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "tutor"."use" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"day" date NOT NULL,
	"explanation_id" integer,
	"helpful" boolean
);
--> statement-breakpoint
ALTER TABLE "tutor"."use" ADD CONSTRAINT "use_explanation_id_explanation_id_fk" FOREIGN KEY ("explanation_id") REFERENCES "tutor"."explanation"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "explanation_created_idx" ON "tutor"."explanation" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "use_user_day_idx" ON "tutor"."use" USING btree ("user_id","day");--> statement-breakpoint
CREATE INDEX "use_explanation_idx" ON "tutor"."use" USING btree ("explanation_id");