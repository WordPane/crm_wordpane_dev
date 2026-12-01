CREATE TABLE maintenance_alert_receipts (
  project_plan_id uuid NOT NULL REFERENCES project_plans(id) ON DELETE CASCADE,
  period_start date NOT NULL,
  kind varchar(20) NOT NULL CHECK (kind IN ('adjustment', 'page')),
  PRIMARY KEY (project_plan_id, period_start, kind)
);
