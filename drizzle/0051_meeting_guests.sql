ALTER TABLE meetings
  ADD COLUMN guest_emails text[] NOT NULL DEFAULT '{}',
  ADD COLUMN email_invite boolean NOT NULL DEFAULT false;
--> statement-breakpoint
UPDATE meetings
SET guest_emails = ARRAY[lower(btrim(guest_email))]
WHERE nullif(btrim(guest_email), '') IS NOT NULL;
