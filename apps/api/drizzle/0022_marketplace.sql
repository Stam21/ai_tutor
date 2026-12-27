CREATE TABLE "marketplace"."ledger" (
	"purchase_id" text NOT NULL,
	"kind" text NOT NULL,
	"account" text NOT NULL,
	"amount_cents" integer NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "ledger_purchase_id_kind_account_pk" PRIMARY KEY("purchase_id","kind","account")
);
--> statement-breakpoint
CREATE TABLE "marketplace"."product" (
	"id" serial PRIMARY KEY NOT NULL,
	"teacher_id" integer NOT NULL,
	"draft" jsonb NOT NULL,
	"live" jsonb,
	"status" text DEFAULT 'draft' NOT NULL,
	"note" text,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "marketplace"."product_review" (
	"id" serial PRIMARY KEY NOT NULL,
	"product_id" integer NOT NULL,
	"user_id" text NOT NULL,
	"rating" integer NOT NULL,
	"text" text NOT NULL,
	"status" text NOT NULL,
	"reported" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "product_review_product_id_user_id_unique" UNIQUE("product_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "marketplace"."purchase" (
	"id" text PRIMARY KEY NOT NULL,
	"product_id" integer NOT NULL,
	"title" text NOT NULL,
	"student_id" text NOT NULL,
	"buyer_id" text NOT NULL,
	"amount_cents" integer NOT NULL,
	"fee_cents" integer NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"payment_intent" text,
	"receipt_mark" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"paid_at" timestamp,
	"refunded_at" timestamp,
	CONSTRAINT "purchase_payment_intent_unique" UNIQUE("payment_intent")
);
--> statement-breakpoint
CREATE TABLE "marketplace"."purchase_request" (
	"student_id" text NOT NULL,
	"product_id" integer NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "purchase_request_student_id_product_id_pk" PRIMARY KEY("student_id","product_id")
);
--> statement-breakpoint
CREATE TABLE "marketplace"."teacher" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"display_name" text NOT NULL,
	"bio" text NOT NULL,
	"subjects" text[] NOT NULL,
	"qualifications" text NOT NULL,
	"legal_name" text NOT NULL,
	"afm" text NOT NULL,
	"employment" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"note" text,
	"stripe_account" text,
	"payouts" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "teacher_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
ALTER TABLE "content"."exercise" ADD COLUMN "owner_id" text;--> statement-breakpoint
ALTER TABLE "marketplace"."ledger" ADD CONSTRAINT "ledger_purchase_id_purchase_id_fk" FOREIGN KEY ("purchase_id") REFERENCES "marketplace"."purchase"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marketplace"."product" ADD CONSTRAINT "product_teacher_id_teacher_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "marketplace"."teacher"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marketplace"."product_review" ADD CONSTRAINT "product_review_product_id_product_id_fk" FOREIGN KEY ("product_id") REFERENCES "marketplace"."product"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marketplace"."purchase" ADD CONSTRAINT "purchase_product_id_product_id_fk" FOREIGN KEY ("product_id") REFERENCES "marketplace"."product"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marketplace"."purchase_request" ADD CONSTRAINT "purchase_request_product_id_product_id_fk" FOREIGN KEY ("product_id") REFERENCES "marketplace"."product"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "product_teacher_idx" ON "marketplace"."product" USING btree ("teacher_id");--> statement-breakpoint
CREATE INDEX "purchase_student_idx" ON "marketplace"."purchase" USING btree ("student_id");--> statement-breakpoint
CREATE INDEX "purchase_product_idx" ON "marketplace"."purchase" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "exercise_owner_idx" ON "content"."exercise" USING btree ("owner_id");