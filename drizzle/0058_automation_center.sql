CREATE TABLE automation_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL,
  started_at timestamptz NOT NULL,
  found integer NOT NULL DEFAULT 0,
  failures integer NOT NULL DEFAULT 0,
  notices jsonb NOT NULL DEFAULT '[]'::jsonb
);
--> statement-breakpoint
CREATE INDEX automation_runs_started_idx ON automation_runs (started_at);
--> statement-breakpoint
UPDATE weekly_billing_preview_receipts
SET review_date = review_date - (extract(isodow from review_date)::integer - 1)
WHERE extract(isodow from review_date) = 5;
