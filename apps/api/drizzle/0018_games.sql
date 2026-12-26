CREATE SCHEMA "games";
--> statement-breakpoint
CREATE TABLE "games"."server" (
	"id" text PRIMARY KEY NOT NULL,
	"last_seen" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "games"."match" (
	"id" serial PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"subject" text NOT NULL,
	"chapter_id" integer,
	"server_id" text NOT NULL,
	"player_a" text,
	"player_b" text,
	"questions" jsonb NOT NULL,
	"score_a" integer,
	"score_b" integer,
	"delta_a" integer,
	"delta_b" integer,
	"flags" text[] DEFAULT '{}' NOT NULL,
	"started_at" timestamp NOT NULL,
	"finished_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "games"."match_answer" (
	"match_id" integer NOT NULL,
	"question" integer NOT NULL,
	"player" integer NOT NULL,
	"user_id" text,
	"version_id" integer NOT NULL,
	"answer" jsonb,
	"correct" boolean NOT NULL,
	"ms" integer NOT NULL,
	"points" integer NOT NULL,
	CONSTRAINT "match_answer_match_id_question_player_pk" PRIMARY KEY("match_id","question","player")
);
--> statement-breakpoint
CREATE TABLE "games"."rating" (
	"user_id" text NOT NULL,
	"subject" text NOT NULL,
	"rating" integer NOT NULL,
	"games" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "rating_user_id_subject_pk" PRIMARY KEY("user_id","subject")
);
--> statement-breakpoint
CREATE TABLE "games"."season_rating" (
	"season" text NOT NULL,
	"subject" text NOT NULL,
	"school_class" text NOT NULL,
	"user_id" text NOT NULL,
	"rating" integer NOT NULL,
	"games" integer NOT NULL,
	"wins" integer NOT NULL,
	CONSTRAINT "season_rating_season_subject_user_id_pk" PRIMARY KEY("season","subject","user_id")
);
--> statement-breakpoint
ALTER TABLE "games"."match_answer" ADD CONSTRAINT "match_answer_match_id_match_id_fk" FOREIGN KEY ("match_id") REFERENCES "games"."match"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "match_player_a_idx" ON "games"."match" USING btree ("player_a","id");--> statement-breakpoint
CREATE INDEX "match_player_b_idx" ON "games"."match" USING btree ("player_b","id");--> statement-breakpoint
CREATE INDEX "match_status_idx" ON "games"."match" USING btree ("status");--> statement-breakpoint
CREATE INDEX "match_answer_user_idx" ON "games"."match_answer" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "match_answer_version_idx" ON "games"."match_answer" USING btree ("version_id");--> statement-breakpoint
CREATE INDEX "season_rating_board_idx" ON "games"."season_rating" USING btree ("season","subject","school_class","rating");