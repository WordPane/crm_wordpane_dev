CREATE TABLE task_assignees (
  task_id uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (task_id, user_id)
);
--> statement-breakpoint
CREATE INDEX task_assignees_user_idx ON task_assignees(user_id);
--> statement-breakpoint
CREATE TABLE task_recurrence_assignees (
  rule_id uuid NOT NULL REFERENCES task_recurrence_rules(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (rule_id, user_id)
);
--> statement-breakpoint
CREATE TABLE task_reminder_receipts (
  task_id uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  latest_date date NOT NULL,
  PRIMARY KEY (task_id, user_id)
);
--> statement-breakpoint
INSERT INTO task_reminder_receipts (task_id, user_id, latest_date)
SELECT id, owner_id, (last_reminder_at AT TIME ZONE 'America/Sao_Paulo')::date
FROM tasks WHERE owner_id IS NOT NULL AND last_reminder_at IS NOT NULL;
