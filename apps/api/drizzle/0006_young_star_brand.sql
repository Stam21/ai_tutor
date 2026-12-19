ALTER TABLE "content"."exercise" ADD COLUMN "title" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "content"."exercise" ALTER COLUMN "title" DROP DEFAULT;
