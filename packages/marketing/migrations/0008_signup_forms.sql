CREATE TABLE marketing.signup_form (
  id text PRIMARY KEY,
  store_id text NOT NULL REFERENCES public.organization(id),
  name text NOT NULL,
  slug text NOT NULL,
  purpose_id text NOT NULL,
  copy jsonb NOT NULL,
  revision integer NOT NULL DEFAULT 1,
  published boolean NOT NULL DEFAULT false,
  UNIQUE (store_id, id),
  UNIQUE (store_id, slug),
  FOREIGN KEY (store_id, purpose_id) REFERENCES marketing.purpose (store_id, id)
);

CREATE TABLE marketing.signup_workflow_trigger (
  store_id text NOT NULL,
  workflow_id text NOT NULL,
  form_id text NOT NULL,
  PRIMARY KEY (workflow_id, form_id),
  FOREIGN KEY (store_id, workflow_id) REFERENCES marketing.workflow (store_id, id),
  FOREIGN KEY (store_id, form_id) REFERENCES marketing.signup_form (store_id, id)
);
CREATE INDEX marketing_signup_trigger_form ON marketing.signup_workflow_trigger (store_id, form_id);

ALTER TABLE marketing.topic_invitation
  ADD COLUMN signup_form_id text,
  ADD COLUMN signup_workflow_ids text[] NOT NULL DEFAULT '{}',
  ADD COLUMN signup_wording text,
  ADD FOREIGN KEY (store_id, signup_form_id) REFERENCES marketing.signup_form (store_id, id);
CREATE INDEX marketing_invitation_signup ON marketing.topic_invitation (store_id, contact_id, signup_form_id, created_at DESC)
  WHERE signup_form_id IS NOT NULL AND revoked_at IS NULL;

ALTER TABLE marketing.consent_event DROP CONSTRAINT consent_event_method_check,
  ADD CONSTRAINT consent_event_method_check CHECK (method IN ('checkout','invitation','signup-form','unsubscribe-page','email-client','preferences','admin','bounce','complaint','provider','legacy'));
