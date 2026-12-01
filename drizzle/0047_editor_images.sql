CREATE TABLE "editor_images" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"uploaded_by" uuid NOT NULL,
	"comment_id" uuid,
	"message_id" uuid,
	"article_id" uuid,
	"content_type" varchar(32) NOT NULL,
	"bytes" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "editor_images" ADD CONSTRAINT "editor_images_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "editor_images" ADD CONSTRAINT "editor_images_comment_id_comments_id_fk" FOREIGN KEY ("comment_id") REFERENCES "public"."comments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "editor_images" ADD CONSTRAINT "editor_images_message_id_demand_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."demand_messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "editor_images" ADD CONSTRAINT "editor_images_article_id_kb_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."kb_articles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "editor_images_article_idx" ON "editor_images" USING btree ("article_id");--> statement-breakpoint
UPDATE demands SET demands_task_id = NULL WHERE demands_task_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM tasks WHERE tasks.id = demands.demands_task_id);--> statement-breakpoint
ALTER TABLE "demands" ADD CONSTRAINT "demands_demands_task_id_tasks_id_fk" FOREIGN KEY ("demands_task_id") REFERENCES "public"."tasks"("id") ON DELETE set null ON UPDATE no action;