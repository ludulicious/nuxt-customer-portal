CREATE TABLE marketing.topic_invitation (
  id text PRIMARY KEY,
  store_id text NOT NULL,
  contact_id text NOT NULL,
  purpose_id text NOT NULL,
  purpose_label text NOT NULL,
  locale text NOT NULL CHECK (locale IN ('en','nl')),
  invited_by text REFERENCES public."user"(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  confirmed_at timestamptz,
  revoked_at timestamptz,
  UNIQUE (store_id, contact_id, id),
  FOREIGN KEY (store_id, contact_id) REFERENCES marketing.contact (store_id, id),
  FOREIGN KEY (store_id, purpose_id) REFERENCES marketing.purpose (store_id, id)
);
CREATE INDEX marketing_topic_invitation_open ON marketing.topic_invitation (contact_id, purpose_id, expires_at)
  WHERE confirmed_at IS NULL AND revoked_at IS NULL;

ALTER TABLE marketing.delivery
  ADD COLUMN topic_invitation_id text,
  DROP CONSTRAINT delivery_kind_check,
  ADD CONSTRAINT delivery_kind_check CHECK (kind IN ('confirmation','topic-invitation','workflow','broadcast')),
  ADD CONSTRAINT delivery_topic_invitation_check CHECK ((kind='topic-invitation')=(topic_invitation_id IS NOT NULL)),
  ADD FOREIGN KEY (store_id, contact_id, topic_invitation_id)
    REFERENCES marketing.topic_invitation (store_id, contact_id, id);
