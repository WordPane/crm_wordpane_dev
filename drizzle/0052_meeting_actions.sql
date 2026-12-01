CREATE TABLE meeting_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  meeting_id uuid NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
  title varchar(220) NOT NULL,
  due_date date NOT NULL,
  completed_at timestamptz,
  revision integer NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE INDEX meeting_actions_meeting_idx ON meeting_actions (meeting_id);
--> statement-breakpoint
CREATE TABLE meeting_action_assignees (
  action_id uuid NOT NULL REFERENCES meeting_actions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (action_id, user_id)
);
--> statement-breakpoint
CREATE INDEX meeting_action_assignees_user_idx ON meeting_action_assignees (user_id);
