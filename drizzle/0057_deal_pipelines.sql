CREATE TABLE deal_pipelines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(80) NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
INSERT INTO deal_pipelines (id, name)
VALUES ('ce9b6d46-a5fa-4ad6-ba31-000000000001', 'Projetos sob medida'),
       ('ce9b6d46-a5fa-4ad6-ba31-000000000002', 'Manutenção');
--> statement-breakpoint
ALTER TABLE deal_stages
  ADD COLUMN pipeline_id uuid NOT NULL DEFAULT 'ce9b6d46-a5fa-4ad6-ba31-000000000001' REFERENCES deal_pipelines(id),
  DROP CONSTRAINT deal_stages_name_unique;
--> statement-breakpoint
CREATE UNIQUE INDEX deal_stages_pipeline_name_idx ON deal_stages(pipeline_id, name);
--> statement-breakpoint
CREATE UNIQUE INDEX deal_stages_pipeline_stage_idx ON deal_stages(pipeline_id, id);
--> statement-breakpoint
ALTER TABLE deals
  ADD COLUMN pipeline_id uuid NOT NULL DEFAULT 'ce9b6d46-a5fa-4ad6-ba31-000000000001' REFERENCES deal_pipelines(id),
  ADD CONSTRAINT deals_pipeline_stage_fk FOREIGN KEY (pipeline_id, stage_id) REFERENCES deal_stages(pipeline_id, id) ON DELETE SET NULL (stage_id);
--> statement-breakpoint
CREATE INDEX deals_pipeline_idx ON deals(pipeline_id);
--> statement-breakpoint
INSERT INTO deal_stages (pipeline_id, name, color, position, probability, is_final, is_won)
SELECT 'ce9b6d46-a5fa-4ad6-ba31-000000000002', name, color, position, probability, is_final, is_won
FROM (VALUES
  ('Avaliar site', '#3b82f6', 0, 15, false, false),
  ('Escolher plano', '#8b5cf6', 1, 40, false, false),
  ('Aguardando contratação', '#f59e0b', 2, 75, false, false),
  ('Contratado', '#22c55e', 3, 100, true, true),
  ('Perdido', '#ef4444', 4, 0, true, false)
) AS steps(name, color, position, probability, is_final, is_won);
