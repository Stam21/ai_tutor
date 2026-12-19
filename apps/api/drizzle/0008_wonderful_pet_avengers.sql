CREATE TABLE "practice"."reveal" (
	"id" serial PRIMARY KEY NOT NULL,
	"attempt_id" integer NOT NULL,
	"level" text NOT NULL,
	"step_index" integer,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "reveal_attempt_step_uq" UNIQUE("attempt_id","step_index")
);
--> statement-breakpoint
ALTER TABLE "practice"."reveal" ADD CONSTRAINT "reveal_attempt_id_attempt_id_fk" FOREIGN KEY ("attempt_id") REFERENCES "practice"."attempt"("id") ON DELETE cascade ON UPDATE no action;