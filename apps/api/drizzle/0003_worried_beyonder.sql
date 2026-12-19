CREATE SCHEMA "content";
--> statement-breakpoint
CREATE TABLE "content"."exercise" (
	"id" serial PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"subject" text NOT NULL,
	"difficulty" integer NOT NULL,
	"source" text,
	"tags" text[] DEFAULT '{}' NOT NULL,
	"license" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"current_version_id" integer,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "exercise_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "content"."exercise_objective" (
	"exercise_id" integer NOT NULL,
	"objective_id" integer NOT NULL,
	CONSTRAINT "exercise_objective_exercise_id_objective_id_unique" UNIQUE("exercise_id","objective_id")
);
--> statement-breakpoint
CREATE TABLE "content"."exercise_version" (
	"id" serial PRIMARY KEY NOT NULL,
	"exercise_id" integer NOT NULL,
	"version" integer NOT NULL,
	"body" jsonb NOT NULL,
	"solution" jsonb NOT NULL,
	"answer_spec" jsonb NOT NULL,
	"published_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "exercise_version_exercise_id_version_unique" UNIQUE("exercise_id","version")
);
--> statement-breakpoint
CREATE TABLE "content"."media" (
	"id" text PRIMARY KEY NOT NULL,
	"url" text NOT NULL,
	"mime_type" text NOT NULL,
	"alt" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "content"."exercise_objective" ADD CONSTRAINT "exercise_objective_exercise_id_exercise_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "content"."exercise"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content"."exercise_version" ADD CONSTRAINT "exercise_version_exercise_id_exercise_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "content"."exercise"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "exercise_subject_idx" ON "content"."exercise" USING btree ("subject");