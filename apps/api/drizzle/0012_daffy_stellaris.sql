CREATE TABLE "identity"."parent_link" (
	"parent_id" text NOT NULL,
	"student_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "parent_link_parent_id_student_id_pk" PRIMARY KEY("parent_id","student_id")
);
--> statement-breakpoint
CREATE TABLE "identity"."parent_link_token" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"student_id" text NOT NULL,
	"expires_at" timestamp NOT NULL
);
--> statement-breakpoint
ALTER TABLE "identity"."parent_link" ADD CONSTRAINT "parent_link_parent_id_user_id_fk" FOREIGN KEY ("parent_id") REFERENCES "identity"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "identity"."parent_link" ADD CONSTRAINT "parent_link_student_id_user_id_fk" FOREIGN KEY ("student_id") REFERENCES "identity"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "identity"."parent_link_token" ADD CONSTRAINT "parent_link_token_student_id_user_id_fk" FOREIGN KEY ("student_id") REFERENCES "identity"."user"("id") ON DELETE cascade ON UPDATE no action;