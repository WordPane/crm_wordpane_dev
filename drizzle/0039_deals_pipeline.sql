CREATE TYPE "public"."deal_source" AS ENUM('site', 'indicacao', 'whatsapp', 'instagram', 'google', 'linkedin', 'prospeccao', 'evento', 'cliente_atual', 'outro');--> statement-breakpoint
CREATE TABLE "deal_stages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(80) NOT NULL,
	"color" varchar(20) DEFAULT '#00d164' NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"is_final" boolean DEFAULT false NOT NULL,
	"is_won" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "deal_stages_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "deals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"number" serial NOT NULL,
	"title" varchar(220) NOT NULL,
	"contact_name" varchar(160) NOT NULL,
	"contact_email" varchar(255),
	"contact_phone" varchar(20),
	"contact_company" varchar(255),
	"contact_position" varchar(120),
	"company_id" uuid,
	"stage_id" uuid,
	"source" "deal_source" DEFAULT 'outro' NOT NULL,
	"value_cents" integer DEFAULT 0 NOT NULL,
	"recurring" boolean DEFAULT false NOT NULL,
	"service_id" uuid,
	"owner_id" uuid,
	"expected_close_date" date,
	"next_contact_at" timestamp with time zone,
	"notes" text,
	"lost_reason" text,
	"quote_id" uuid,
	"position" integer DEFAULT 0 NOT NULL,
	"closed_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_stage_id_deal_stages_id_fk" FOREIGN KEY ("stage_id") REFERENCES "public"."deal_stages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."services"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_quote_id_quotes_id_fk" FOREIGN KEY ("quote_id") REFERENCES "public"."quotes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "deals_number_key" ON "deals" USING btree ("number");--> statement-breakpoint
CREATE INDEX "deals_stage_idx" ON "deals" USING btree ("stage_id","position");--> statement-breakpoint
CREATE INDEX "deals_owner_idx" ON "deals" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "deals_company_idx" ON "deals" USING btree ("company_id");--> statement-breakpoint
CREATE INDEX "deals_next_contact_idx" ON "deals" USING btree ("next_contact_at");--> statement-breakpoint
INSERT INTO "deal_stages" ("name","color","position","is_final","is_won") VALUES
 ('Novo lead','#38bdf8',0,false,false),
 ('Contato feito','#a78bfa',1,false,false),
 ('Reunião agendada','#f59e0b',2,false,false),
 ('Proposta enviada','#fb923c',3,false,false),
 ('Negociação','#f472b6',4,false,false),
 ('Ganho','#00d164',5,true,true),
 ('Perdido','#94a3b8',6,true,false)
ON CONFLICT ("name") DO NOTHING;
