CREATE TABLE "content"."version_comment" (
	"id" serial PRIMARY KEY NOT NULL,
	"version_id" integer NOT NULL,
	"author_id" text NOT NULL,
	"text" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "content"."exercise_version" ADD COLUMN "created_by" text;--> statement-breakpoint
ALTER TABLE "content"."version_comment" ADD CONSTRAINT "version_comment_version_id_exercise_version_id_fk" FOREIGN KEY ("version_id") REFERENCES "content"."exercise_version"("id") ON DELETE cascade ON UPDATE no action;