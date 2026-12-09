ALTER TABLE marketing.email_definition
  ADD COLUMN is_template boolean NOT NULL DEFAULT true,
  ADD CONSTRAINT email_definition_default_template_check CHECK (default_for IS NULL OR is_template);

DROP INDEX marketing.marketing_email_definition_name;
CREATE UNIQUE INDEX marketing_email_definition_name
  ON marketing.email_definition (store_id, lower(name))
  WHERE is_template;
