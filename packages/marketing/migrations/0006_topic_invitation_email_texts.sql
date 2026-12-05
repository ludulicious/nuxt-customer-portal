ALTER TABLE marketing.email_definition
  DROP CONSTRAINT email_definition_kind_check,
  ADD CONSTRAINT email_definition_kind_check CHECK (kind IN ('marketing','appointment','topic-invitation')),
  ADD UNIQUE (store_id, id);

ALTER TABLE marketing.purpose
  ADD COLUMN invitation_email_id text,
  ADD FOREIGN KEY (store_id, invitation_email_id) REFERENCES marketing.email_definition (store_id, id);
