CREATE TABLE "practice"."bookmark" (
	"user_id" text NOT NULL,
	"exercise_id" integer NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "bookmark_user_id_exercise_id_pk" PRIMARY KEY("user_id","exercise_id")
);
--> statement-breakpoint
CREATE TABLE "practice"."note" (
	"user_id" text NOT NULL,
	"exercise_id" integer NOT NULL,
	"body" text NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "note_user_id_exercise_id_pk" PRIMARY KEY("user_id","exercise_id")
);
