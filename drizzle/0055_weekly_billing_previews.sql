CREATE TABLE weekly_billing_preview_receipts (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  review_date date NOT NULL,
  PRIMARY KEY (user_id, review_date)
);
