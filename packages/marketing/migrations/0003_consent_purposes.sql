CREATE TABLE marketing.purpose (
  id text PRIMARY KEY,
  store_id text NOT NULL REFERENCES public.organization(id),
  name text NOT NULL,
  label jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, id)
);
CREATE UNIQUE INDEX marketing_purpose_name ON marketing.purpose (store_id, lower(name));

ALTER TABLE marketing.contact
  DROP CONSTRAINT contact_status_check,
  ALTER COLUMN status SET DEFAULT 'none',
  ADD CONSTRAINT contact_status_check CHECK (status IN ('none','pending','confirmed','unsubscribed','suppressed'));

CREATE TABLE marketing.permission (
  store_id text NOT NULL,
  contact_id text NOT NULL,
  purpose_id text NOT NULL,
  granted_at timestamptz,
  withdrawn_at timestamptz,
  PRIMARY KEY (contact_id, purpose_id),
  FOREIGN KEY (store_id, contact_id) REFERENCES marketing.contact (store_id, id),
  FOREIGN KEY (store_id, purpose_id) REFERENCES marketing.purpose (store_id, id)
);

ALTER TABLE marketing.source
  ADD COLUMN purpose_id text,
  ADD COLUMN purpose_label text,
  ADD FOREIGN KEY (store_id, purpose_id) REFERENCES marketing.purpose (store_id, id);

ALTER TABLE marketing.workflow_version
  ADD COLUMN store_id text,
  ADD COLUMN purpose_id text;

UPDATE marketing.workflow_version v SET store_id=w.store_id
FROM marketing.workflow w WHERE v.workflow_id=w.id;

ALTER TABLE marketing.workflow_version
  ALTER COLUMN store_id SET NOT NULL,
  ADD FOREIGN KEY (store_id, workflow_id) REFERENCES marketing.workflow (store_id, id),
  ADD FOREIGN KEY (store_id, purpose_id) REFERENCES marketing.purpose (store_id, id);

ALTER TABLE marketing.broadcast
  ADD COLUMN purpose_id text,
  ADD FOREIGN KEY (store_id, purpose_id) REFERENCES marketing.purpose (store_id, id);

CREATE TABLE marketing.client_contact (
  store_id text NOT NULL,
  client_id text NOT NULL REFERENCES public.organization(id) ON DELETE CASCADE,
  contact_id text NOT NULL,
  PRIMARY KEY (store_id, client_id),
  FOREIGN KEY (store_id, contact_id) REFERENCES marketing.contact (store_id, id)
);
CREATE INDEX marketing_client_contact_lookup ON marketing.client_contact (store_id, contact_id);

-- Keep earlier consent evidence and delivery history without granting any new purpose.
UPDATE marketing.source SET processed=true WHERE NOT processed;
UPDATE marketing.contact
SET status='none', confirmation_token=NULL, confirmation_expires_at=NULL
WHERE status IN ('pending','confirmed');
UPDATE marketing.enrollment SET state='stopped' WHERE state='active';
UPDATE marketing.delivery SET status='skipped', error='No consent purpose recorded' WHERE status='queued';
