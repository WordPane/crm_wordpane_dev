CREATE TYPE "company_access_mode" AS ENUM ('legacy', 'selected', 'all');
--> statement-breakpoint
ALTER TABLE "users"
  ADD COLUMN "company_access_mode" "company_access_mode" NOT NULL DEFAULT 'legacy',
  ADD COLUMN "allowed_modules" text[],
  ADD COLUMN "session_version" integer NOT NULL DEFAULT 0,
  ADD COLUMN "deleted_at" timestamp with time zone;
--> statement-breakpoint
CREATE TABLE "admin_company_exclusions" (
  "admin_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  PRIMARY KEY ("admin_id", "company_id")
);
--> statement-breakpoint
ALTER TABLE "notifications"
  ADD COLUMN "company_id" uuid REFERENCES "companies"("id") ON DELETE CASCADE,
  ADD COLUMN "scope_recorded" boolean NOT NULL DEFAULT false;
--> statement-breakpoint
-- Avisos novos e antigos podem apontar para o registro, sem trazer a empresa na URL.
CREATE FUNCTION crm_notice_company(link text) RETURNS uuid
LANGUAGE plpgsql STABLE STRICT AS $$
DECLARE
  parts text[];
  record_id uuid;
  result uuid;
BEGIN
  parts := regexp_match(link, '^/(admin|portal)/(clientes|projetos|tarefas|demandas|vendas|orcamentos)/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})([/?#]|$)', 'i');
  IF parts IS NULL THEN RETURN NULL; END IF;
  record_id := parts[3]::uuid;
  CASE parts[2]
    WHEN 'clientes' THEN SELECT id INTO result FROM companies WHERE id = record_id;
    WHEN 'projetos' THEN SELECT company_id INTO result FROM projects WHERE id = record_id;
    WHEN 'tarefas' THEN SELECT p.company_id INTO result FROM tasks t JOIN projects p ON p.id = t.project_id WHERE t.id = record_id;
    WHEN 'demandas' THEN SELECT company_id INTO result FROM demands WHERE id = record_id;
    WHEN 'vendas' THEN SELECT company_id INTO result FROM deals WHERE id = record_id;
    WHEN 'orcamentos' THEN SELECT company_id INTO result FROM quotes WHERE id = record_id;
    ELSE RETURN NULL;
  END CASE;
  RETURN result;
END;
$$;
--> statement-breakpoint
WITH mapped AS MATERIALIZED (
  SELECT id, crm_notice_company(href) AS company_id FROM notifications WHERE href LIKE '/admin/%'
)
UPDATE notifications n SET company_id = m.company_id, scope_recorded = true
FROM mapped m WHERE n.id = m.id AND m.company_id IS NOT NULL;
