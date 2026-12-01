ALTER TYPE milestone_status ADD VALUE IF NOT EXISTS 'aguardando_cliente';
--> statement-breakpoint
ALTER TYPE milestone_status ADD VALUE IF NOT EXISTS 'em_revisao';
--> statement-breakpoint
CREATE TABLE milestone_requests (
 id uuid PRIMARY KEY, milestone_id uuid NOT NULL REFERENCES milestones(id) ON DELETE CASCADE,
 company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
 recipient_id uuid REFERENCES users(id) ON DELETE SET NULL,
 requested_by uuid REFERENCES users(id) ON DELETE SET NULL,
 instruction text NOT NULL, due_date date NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 response text, responded_at timestamptz, closed_at timestamptz, reminded_at timestamptz
);
--> statement-breakpoint
CREATE UNIQUE INDEX milestone_requests_active_idx ON milestone_requests(milestone_id) WHERE closed_at IS NULL;
--> statement-breakpoint
CREATE INDEX milestone_requests_due_idx ON milestone_requests(due_date) WHERE closed_at IS NULL AND responded_at IS NULL AND reminded_at IS NULL;
--> statement-breakpoint
CREATE FUNCTION crm_close_transferred_project_requests() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  WITH closed AS (
    UPDATE milestone_requests r SET closed_at = now() FROM milestones m
    WHERE m.project_id = NEW.id AND m.id = r.milestone_id AND r.closed_at IS NULL
    RETURNING r.milestone_id
  )
  UPDATE milestones SET status = 'em_andamento', updated_at = now() WHERE id IN (SELECT milestone_id FROM closed);
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER projects_close_transferred_requests AFTER UPDATE OF company_id ON projects
FOR EACH ROW WHEN (OLD.company_id IS DISTINCT FROM NEW.company_id) EXECUTE FUNCTION crm_close_transferred_project_requests();
