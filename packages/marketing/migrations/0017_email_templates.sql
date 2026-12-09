ALTER TABLE marketing.email_definition
  ADD COLUMN html text,
  ADD COLUMN default_for text,
  ADD CONSTRAINT email_definition_default_for_check CHECK (
    default_for IS NULL
    OR (default_for IN ('download', 'newsletter') AND kind = 'marketing')
    OR (default_for = 'appointment' AND kind = 'appointment')
  );

CREATE UNIQUE INDEX marketing_email_definition_default
  ON marketing.email_definition (store_id, default_for)
  WHERE default_for IS NOT NULL;
