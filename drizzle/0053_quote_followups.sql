ALTER TABLE quotes ADD COLUMN followup_owner_id uuid REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN followup_on date;
--> statement-breakpoint
CREATE TABLE quote_followup_entries (
  id uuid PRIMARY KEY,
  quote_id uuid NOT NULL REFERENCES quotes(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES users(id) ON DELETE SET NULL,
  note text NOT NULL,
  due_date date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX quote_followup_entries_quote_idx ON quote_followup_entries (quote_id, created_at);
--> statement-breakpoint
UPDATE quotes q SET followup_owner_id = (
  SELECT a.actor_id FROM activities a INNER JOIN users u ON u.id = a.actor_id
  WHERE a.entity_type = 'quote' AND a.entity_id = q.id AND a.action = 'quote.sent'
    AND u.role IN ('super_admin','admin')
  ORDER BY a.created_at DESC, a.id LIMIT 1
) WHERE q.status = 'sent';
