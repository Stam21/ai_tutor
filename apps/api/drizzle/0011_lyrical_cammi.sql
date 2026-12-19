CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
ALTER TABLE "content"."exercise" ADD COLUMN "year" integer;--> statement-breakpoint
ALTER TABLE "content"."exercise" ADD COLUMN "search_text" text;--> statement-breakpoint
CREATE INDEX "exercise_search_trgm_idx" ON "content"."exercise" USING gin ("search_text" gin_trgm_ops);