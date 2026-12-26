CREATE SCHEMA "community";
--> statement-breakpoint
CREATE TABLE "community"."audit_log" (
	"id" serial PRIMARY KEY NOT NULL,
	"actor_id" text NOT NULL,
	"subject_id" text,
	"action" text NOT NULL,
	"target" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "community"."block" (
	"user_id" text NOT NULL,
	"blocked_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "block_user_id_blocked_id_pk" PRIMARY KEY("user_id","blocked_id")
);
--> statement-breakpoint
CREATE TABLE "community"."friendship" (
	"from_id" text NOT NULL,
	"to_id" text NOT NULL,
	"accepted" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "friendship_from_id_to_id_pk" PRIMARY KEY("from_id","to_id")
);
--> statement-breakpoint
CREATE TABLE "community"."group_member" (
	"group_id" text NOT NULL,
	"user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "group_member_group_id_user_id_pk" PRIMARY KEY("group_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "community"."message" (
	"id" serial PRIMARY KEY NOT NULL,
	"from_id" text NOT NULL,
	"to_id" text NOT NULL,
	"body" text NOT NULL,
	"removed" boolean DEFAULT false NOT NULL,
	"read_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "community"."notification" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"from_id" text,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"read_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "community"."post" (
	"id" serial PRIMARY KEY NOT NULL,
	"thread_id" integer,
	"group_id" text,
	"author_id" text,
	"subject" text,
	"chapter_id" integer,
	"exercise_id" integer,
	"title" text DEFAULT '' NOT NULL,
	"body" text NOT NULL,
	"image" text,
	"status" text DEFAULT 'visible' NOT NULL,
	"accepted_id" integer,
	"search" text DEFAULT '' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "community"."profile" (
	"user_id" text PRIMARY KEY NOT NULL,
	"nickname" text NOT NULL,
	"nickname_key" text NOT NULL,
	"avatar" text NOT NULL,
	"subjects" text[] DEFAULT '{}' NOT NULL,
	"show_class" boolean DEFAULT false NOT NULL,
	"show_subjects" boolean DEFAULT true NOT NULL,
	"show_badges" boolean DEFAULT true NOT NULL,
	"show_rating" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "profile_nickname_key_unique" UNIQUE("nickname_key")
);
--> statement-breakpoint
CREATE TABLE "community"."report" (
	"id" serial PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"target_id" text NOT NULL,
	"subject_id" text,
	"reporter_id" text,
	"reason" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"quote" text DEFAULT '' NOT NULL,
	"decision" text,
	"decided_by" text,
	"decided_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "community"."sanction" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"report_id" integer,
	"until" timestamp,
	"lifted" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "community"."study_group" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"owner_id" text NOT NULL,
	"code" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "study_group_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "community"."vote" (
	"post_id" integer NOT NULL,
	"user_id" text NOT NULL,
	CONSTRAINT "vote_post_id_user_id_pk" PRIMARY KEY("post_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "community"."group_member" ADD CONSTRAINT "group_member_group_id_study_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "community"."study_group"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "community"."post" ADD CONSTRAINT "post_thread_id_post_id_fk" FOREIGN KEY ("thread_id") REFERENCES "community"."post"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "community"."post" ADD CONSTRAINT "post_group_id_study_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "community"."study_group"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "community"."vote" ADD CONSTRAINT "vote_post_id_post_id_fk" FOREIGN KEY ("post_id") REFERENCES "community"."post"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "block_to_idx" ON "community"."block" USING btree ("blocked_id");--> statement-breakpoint
CREATE INDEX "friendship_to_idx" ON "community"."friendship" USING btree ("to_id");--> statement-breakpoint
CREATE INDEX "group_member_user_idx" ON "community"."group_member" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "message_from_idx" ON "community"."message" USING btree ("from_id","to_id","id");--> statement-breakpoint
CREATE INDEX "message_to_idx" ON "community"."message" USING btree ("to_id","from_id","id");--> statement-breakpoint
CREATE INDEX "notification_user_idx" ON "community"."notification" USING btree ("user_id","id");--> statement-breakpoint
CREATE INDEX "notification_from_idx" ON "community"."notification" USING btree ("from_id");--> statement-breakpoint
CREATE INDEX "post_thread_idx" ON "community"."post" USING btree ("thread_id","id");--> statement-breakpoint
CREATE INDEX "post_subject_idx" ON "community"."post" USING btree ("subject","chapter_id","id");--> statement-breakpoint
CREATE INDEX "post_exercise_idx" ON "community"."post" USING btree ("exercise_id");--> statement-breakpoint
CREATE INDEX "post_group_idx" ON "community"."post" USING btree ("group_id","id");--> statement-breakpoint
CREATE INDEX "post_author_idx" ON "community"."post" USING btree ("author_id","created_at");--> statement-breakpoint
CREATE INDEX "report_open_idx" ON "community"."report" USING btree ("decided_at","id");--> statement-breakpoint
CREATE INDEX "report_target_idx" ON "community"."report" USING btree ("kind","target_id");--> statement-breakpoint
CREATE UNIQUE INDEX "report_once_idx" ON "community"."report" USING btree ("kind","target_id","reporter_id");--> statement-breakpoint
CREATE INDEX "sanction_user_idx" ON "community"."sanction" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "vote_user_idx" ON "community"."vote" USING btree ("user_id");