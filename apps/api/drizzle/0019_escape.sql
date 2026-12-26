CREATE TABLE "games"."escape_player" (
	"run_id" text NOT NULL,
	"user_id" text NOT NULL,
	"solved" integer NOT NULL,
	"shared" integer NOT NULL,
	CONSTRAINT "escape_player_run_id_user_id_pk" PRIMARY KEY("run_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "games"."escape_room" (
	"id" text PRIMARY KEY NOT NULL,
	"draft" jsonb NOT NULL,
	"live" jsonb,
	"status" text DEFAULT 'draft' NOT NULL,
	"edited_by" text NOT NULL,
	"updated_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "games"."escape_run" (
	"id" text PRIMARY KEY NOT NULL,
	"room_id" text NOT NULL,
	"won" boolean NOT NULL,
	"ms" integer NOT NULL,
	"hints" integer NOT NULL,
	"wrong" integer NOT NULL,
	"team" integer NOT NULL,
	"finished_at" timestamp NOT NULL
);
--> statement-breakpoint
ALTER TABLE "games"."escape_player" ADD CONSTRAINT "escape_player_run_id_escape_run_id_fk" FOREIGN KEY ("run_id") REFERENCES "games"."escape_run"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "games"."escape_run" ADD CONSTRAINT "escape_run_room_id_escape_room_id_fk" FOREIGN KEY ("room_id") REFERENCES "games"."escape_room"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "escape_player_user_idx" ON "games"."escape_player" USING btree ("user_id");