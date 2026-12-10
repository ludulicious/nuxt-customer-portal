ALTER TABLE marketing.email_definition
  ADD COLUMN IF NOT EXISTS archived_at timestamptz,
  ADD COLUMN IF NOT EXISTS hidden_starter text CHECK (hidden_starter IS NULL OR hidden_starter IN ('download', 'newsletter', 'appointment'));

ALTER TABLE marketing.email_definition
  DROP CONSTRAINT IF EXISTS email_definition_default_template_check;
ALTER TABLE marketing.email_definition
  ADD CONSTRAINT email_definition_default_template_check
    CHECK (default_for IS NULL OR (is_template AND archived_at IS NULL));

DROP INDEX IF EXISTS marketing.marketing_email_definition_name;
CREATE UNIQUE INDEX marketing_email_definition_name
  ON marketing.email_definition (store_id, lower(name))
  WHERE is_template AND archived_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS marketing_email_definition_hidden_starter
  ON marketing.email_definition (store_id, hidden_starter)
  WHERE hidden_starter IS NOT NULL;
