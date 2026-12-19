CREATE SCHEMA "curriculum";
--> statement-breakpoint
CREATE TABLE "curriculum"."book" (
	"id" serial PRIMARY KEY NOT NULL,
	"subject_id" integer NOT NULL,
	"title" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "curriculum"."chapter" (
	"id" serial PRIMARY KEY NOT NULL,
	"book_id" integer NOT NULL,
	"title" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "curriculum"."group_subject" (
	"group_id" integer NOT NULL,
	"subject_id" integer NOT NULL,
	CONSTRAINT "group_subject_group_id_subject_id_pk" PRIMARY KEY("group_id","subject_id")
);
--> statement-breakpoint
CREATE TABLE "curriculum"."learning_objective" (
	"id" serial PRIMARY KEY NOT NULL,
	"topic_id" integer NOT NULL,
	"description" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "curriculum"."objective_prerequisite" (
	"objective_id" integer NOT NULL,
	"prerequisite_id" integer NOT NULL,
	CONSTRAINT "objective_prerequisite_objective_id_prerequisite_id_pk" PRIMARY KEY("objective_id","prerequisite_id")
);
--> statement-breakpoint
CREATE TABLE "curriculum"."orientation_group" (
	"id" serial PRIMARY KEY NOT NULL,
	"class_id" integer NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "curriculum"."class" (
	"id" serial PRIMARY KEY NOT NULL,
	"school_type_id" text NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "curriculum"."school_type" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "curriculum"."section" (
	"id" serial PRIMARY KEY NOT NULL,
	"chapter_id" integer NOT NULL,
	"title" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "curriculum"."subject" (
	"id" serial PRIMARY KEY NOT NULL,
	"class_id" integer NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "subject_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "curriculum"."syllabus_objective" (
	"syllabus_version_id" integer NOT NULL,
	"objective_id" integer NOT NULL,
	CONSTRAINT "syllabus_objective_syllabus_version_id_objective_id_pk" PRIMARY KEY("syllabus_version_id","objective_id")
);
--> statement-breakpoint
CREATE TABLE "curriculum"."syllabus_version" (
	"id" serial PRIMARY KEY NOT NULL,
	"subject_id" integer NOT NULL,
	"exam_year" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "curriculum"."topic" (
	"id" serial PRIMARY KEY NOT NULL,
	"section_id" integer NOT NULL,
	"title" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "curriculum"."book" ADD CONSTRAINT "book_subject_id_subject_id_fk" FOREIGN KEY ("subject_id") REFERENCES "curriculum"."subject"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curriculum"."chapter" ADD CONSTRAINT "chapter_book_id_book_id_fk" FOREIGN KEY ("book_id") REFERENCES "curriculum"."book"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curriculum"."group_subject" ADD CONSTRAINT "group_subject_group_id_orientation_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "curriculum"."orientation_group"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curriculum"."group_subject" ADD CONSTRAINT "group_subject_subject_id_subject_id_fk" FOREIGN KEY ("subject_id") REFERENCES "curriculum"."subject"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curriculum"."learning_objective" ADD CONSTRAINT "learning_objective_topic_id_topic_id_fk" FOREIGN KEY ("topic_id") REFERENCES "curriculum"."topic"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curriculum"."objective_prerequisite" ADD CONSTRAINT "objective_prerequisite_objective_id_learning_objective_id_fk" FOREIGN KEY ("objective_id") REFERENCES "curriculum"."learning_objective"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curriculum"."objective_prerequisite" ADD CONSTRAINT "objective_prerequisite_prerequisite_id_learning_objective_id_fk" FOREIGN KEY ("prerequisite_id") REFERENCES "curriculum"."learning_objective"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curriculum"."orientation_group" ADD CONSTRAINT "orientation_group_class_id_class_id_fk" FOREIGN KEY ("class_id") REFERENCES "curriculum"."class"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curriculum"."class" ADD CONSTRAINT "class_school_type_id_school_type_id_fk" FOREIGN KEY ("school_type_id") REFERENCES "curriculum"."school_type"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curriculum"."section" ADD CONSTRAINT "section_chapter_id_chapter_id_fk" FOREIGN KEY ("chapter_id") REFERENCES "curriculum"."chapter"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curriculum"."subject" ADD CONSTRAINT "subject_class_id_class_id_fk" FOREIGN KEY ("class_id") REFERENCES "curriculum"."class"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curriculum"."syllabus_objective" ADD CONSTRAINT "syllabus_objective_syllabus_version_id_syllabus_version_id_fk" FOREIGN KEY ("syllabus_version_id") REFERENCES "curriculum"."syllabus_version"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curriculum"."syllabus_objective" ADD CONSTRAINT "syllabus_objective_objective_id_learning_objective_id_fk" FOREIGN KEY ("objective_id") REFERENCES "curriculum"."learning_objective"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curriculum"."syllabus_version" ADD CONSTRAINT "syllabus_version_subject_id_subject_id_fk" FOREIGN KEY ("subject_id") REFERENCES "curriculum"."subject"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curriculum"."topic" ADD CONSTRAINT "topic_section_id_section_id_fk" FOREIGN KEY ("section_id") REFERENCES "curriculum"."section"("id") ON DELETE no action ON UPDATE no action;