CREATE TABLE google_calendar_accounts (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  subject text NOT NULL,
  email text NOT NULL,
  refresh_token text NOT NULL
);
--> statement-breakpoint
ALTER TABLE meetings
  ADD COLUMN google_organizer_id uuid REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN google_account_sub text,
  ADD COLUMN google_meet_url text,
  ADD COLUMN google_revision integer NOT NULL DEFAULT 0,
  ADD COLUMN google_sync_pending boolean NOT NULL DEFAULT false,
  ADD COLUMN google_invite boolean NOT NULL DEFAULT false;
