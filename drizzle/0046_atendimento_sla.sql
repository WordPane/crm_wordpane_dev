ALTER TYPE "public"."demand_status" ADD VALUE 'encerrada';--> statement-breakpoint
CREATE TABLE "kb_readers" (
	"article_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"last_view_day" date,
	"helpful" boolean,
	CONSTRAINT "kb_readers_article_id_user_id_pk" PRIMARY KEY("article_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "demands" ADD COLUMN "assignee_id" uuid;--> statement-breakpoint
ALTER TABLE "demands" ADD COLUMN "first_response_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "demands" ADD COLUMN "resolution_started_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "demands" ADD COLUMN "resolved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "demands" ADD COLUMN "close_warning_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "demands" ADD COLUMN "response_alerted" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "demands" ADD COLUMN "resolution_alerted" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "demands" ADD COLUMN "satisfaction" integer;--> statement-breakpoint
ALTER TABLE "kb_readers" ADD CONSTRAINT "kb_readers_article_id_kb_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."kb_articles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kb_readers" ADD CONSTRAINT "kb_readers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "demands" ADD CONSTRAINT "demands_assignee_id_users_id_fk" FOREIGN KEY ("assignee_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "demands_assignee_idx" ON "demands" USING btree ("assignee_id");
--> statement-breakpoint
UPDATE demands SET resolution_started_at = created_at,
  resolved_at = CASE WHEN status = 'concluida' THEN updated_at END;
--> statement-breakpoint
UPDATE demands d SET first_response_at = first_reply.sent_at
FROM (
  SELECT m.demand_id, min(m.created_at) AS sent_at
  FROM demand_messages m JOIN users u ON u.id = m.author_id
  WHERE NOT m.internal AND u.role IN ('admin', 'super_admin')
  GROUP BY m.demand_id
) first_reply WHERE first_reply.demand_id = d.id;
--> statement-breakpoint
INSERT INTO kb_articles (title, slug, category, summary, body, published) VALUES
('Como abrir uma demanda', 'como-abrir-uma-demanda', 'Atendimento',
 'Envie um pedido à equipe pelo portal e acompanhe a conversa.',
 '<ol><li>Abra Demandas e escolha Nova demanda.</li><li>Selecione o projeto, informe o título, a categoria e a prioridade. Descreva o que precisa e anexe os arquivos relevantes.</li><li>Envie o pedido. Abra a demanda pela lista para ler as respostas e acrescentar informações.</li></ol>', true),
('Como acompanhar uma tarefa do projeto', 'como-acompanhar-uma-tarefa-do-projeto', 'Projetos',
 'Encontre as tarefas compartilhadas pela equipe e veja os detalhes.',
 '<ol><li>Acesse Projetos no portal e escolha o projeto desejado.</li><li>Na lista de tarefas, abra a tarefa para consultar o andamento, os comentários e os arquivos disponíveis.</li></ol>', true),
('Como consultar as cobranças da empresa', 'como-consultar-as-cobrancas-da-empresa', 'Financeiro',
 'Consulte os valores e vencimentos no portal.',
 '<p>Abra Financeiro no portal para consultar as cobranças da sua empresa. Verifique o vencimento e o status. Quando houver um link de pagamento, abra-o para conferir os meios disponíveis.</p>', true)
ON CONFLICT (slug) DO NOTHING;
