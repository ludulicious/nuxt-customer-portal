ALTER TABLE marketing.email_layout
  ADD COLUMN content jsonb NOT NULL DEFAULT '{}'::jsonb;
