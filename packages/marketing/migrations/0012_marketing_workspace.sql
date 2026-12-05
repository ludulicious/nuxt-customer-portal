ALTER TABLE marketing.contact ADD COLUMN first_name text, ADD COLUMN last_name text, ADD COLUMN phone text;
ALTER TABLE marketing.broadcast ALTER COLUMN segment_id DROP NOT NULL;
ALTER TABLE marketing.signup_form ALTER COLUMN purpose_id DROP NOT NULL, ADD COLUMN guide jsonb,
  ADD CONSTRAINT signup_form_purpose_or_guide CHECK (purpose_id IS NOT NULL OR guide IS NOT NULL);
CREATE TABLE marketing.mailing_draft (
  id text PRIMARY KEY, store_id text NOT NULL REFERENCES public.organization(id),
  content jsonb NOT NULL, revision integer NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX marketing_draft_updated ON marketing.mailing_draft(store_id,updated_at DESC);
ALTER TABLE marketing.delivery ADD COLUMN guide_form_id text, ADD COLUMN guide_message jsonb,
  ADD FOREIGN KEY (store_id,guide_form_id) REFERENCES marketing.signup_form(store_id,id),
  DROP CONSTRAINT delivery_kind_check, DROP CONSTRAINT delivery_topic_invitation_check,
  ADD CONSTRAINT delivery_kind_check CHECK (kind IN ('guide','confirmation','topic-invitation','workflow','broadcast')),
  ADD CONSTRAINT delivery_guide_check CHECK ((kind='guide')=(guide_form_id IS NOT NULL AND guide_message IS NOT NULL)),
  ADD CONSTRAINT delivery_topic_invitation_check CHECK (kind='guide' OR (kind='topic-invitation')=(topic_invitation_id IS NOT NULL));
CREATE INDEX marketing_guide_requests ON marketing.delivery(store_id,guide_form_id,contact_id,created_at DESC) WHERE guide_form_id IS NOT NULL;
CREATE TABLE marketing.shared_download (
 token text PRIMARY KEY, store_id text NOT NULL REFERENCES public.organization(id),
 asset_id text NOT NULL REFERENCES products.asset(id) ON DELETE CASCADE,
 UNIQUE(store_id,asset_id)
);
