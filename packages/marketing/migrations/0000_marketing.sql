CREATE SCHEMA IF NOT EXISTS marketing;

CREATE TABLE marketing.settings (
  store_id text PRIMARY KEY REFERENCES public.organization(id),
  api_key text NOT NULL,
  webhook_secret text NOT NULL,
  sender_email text NOT NULL,
  sender_name text NOT NULL,
  address text NOT NULL
);

CREATE TABLE marketing.contact (
  id text PRIMARY KEY,
  store_id text NOT NULL REFERENCES public.organization(id),
  email text NOT NULL,
  name text NOT NULL,
  locale text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','unsubscribed','suppressed')),
  confirmation_token text UNIQUE,
  confirmation_expires_at timestamptz,
  confirmed_at timestamptz,
  withdrawn_at timestamptz,
  unsubscribe_token text NOT NULL UNIQUE,
  UNIQUE (store_id, email),
  UNIQUE (store_id, id)
);

CREATE TABLE marketing.segment (
  id text PRIMARY KEY,
  store_id text NOT NULL REFERENCES public.organization(id),
  name text NOT NULL,
  UNIQUE (store_id, id)
);
CREATE UNIQUE INDEX marketing_segment_name ON marketing.segment (store_id, lower(name));

CREATE TABLE marketing.membership (
  store_id text NOT NULL,
  segment_id text NOT NULL,
  contact_id text NOT NULL,
  PRIMARY KEY (segment_id, contact_id),
  FOREIGN KEY (store_id, segment_id) REFERENCES marketing.segment (store_id, id),
  FOREIGN KEY (store_id, contact_id) REFERENCES marketing.contact (store_id, id)
);

CREATE TABLE marketing.workflow (
  id text PRIMARY KEY,
  store_id text NOT NULL REFERENCES public.organization(id),
  name text NOT NULL,
  revision integer NOT NULL,
  paused boolean NOT NULL DEFAULT false,
  UNIQUE (store_id, id)
);
CREATE UNIQUE INDEX marketing_workflow_name ON marketing.workflow (store_id, lower(name));

CREATE TABLE marketing.workflow_version (
  workflow_id text NOT NULL REFERENCES marketing.workflow(id),
  revision integer NOT NULL,
  steps jsonb NOT NULL,
  PRIMARY KEY (workflow_id, revision)
);

CREATE TABLE marketing.enrollment (
  id text PRIMARY KEY,
  store_id text NOT NULL,
  contact_id text NOT NULL,
  workflow_id text NOT NULL,
  revision integer NOT NULL,
  state text NOT NULL DEFAULT 'active' CHECK (state IN ('active','completed','stopped')),
  UNIQUE (workflow_id, contact_id),
  FOREIGN KEY (store_id, contact_id) REFERENCES marketing.contact (store_id, id),
  FOREIGN KEY (store_id, workflow_id) REFERENCES marketing.workflow (store_id, id),
  FOREIGN KEY (workflow_id, revision) REFERENCES marketing.workflow_version (workflow_id, revision)
);

CREATE TABLE marketing.source (
  order_id text PRIMARY KEY REFERENCES products.orders(id),
  store_id text NOT NULL,
  contact_id text NOT NULL,
  wording text NOT NULL,
  locale text NOT NULL,
  form_revision text NOT NULL,
  consent_at timestamptz NOT NULL,
  confirmed_at timestamptz,
  processed boolean NOT NULL DEFAULT false,
  segment_id text,
  workflow_id text,
  FOREIGN KEY (store_id, contact_id) REFERENCES marketing.contact (store_id, id)
);
CREATE INDEX marketing_pending_source ON marketing.source (contact_id, consent_at) WHERE NOT processed;

CREATE TABLE marketing.broadcast (
  id text PRIMARY KEY,
  store_id text NOT NULL,
  segment_id text NOT NULL,
  name text NOT NULL,
  copy jsonb NOT NULL,
  recipient_count integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (store_id, segment_id) REFERENCES marketing.segment (store_id, id)
);

CREATE TABLE marketing.delivery (
  id text PRIMARY KEY,
  store_id text NOT NULL,
  contact_id text NOT NULL,
  dedupe_key text NOT NULL UNIQUE,
  kind text NOT NULL CHECK (kind IN ('confirmation','workflow','broadcast')),
  enrollment_id text REFERENCES marketing.enrollment(id),
  broadcast_id text REFERENCES marketing.broadcast(id),
  step integer,
  confirmation_token text,
  copy jsonb,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','accepted','delivered','bounced','complained','failed','skipped')),
  due_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0,
  first_attempt_at timestamptz,
  payload jsonb,
  provider_id text UNIQUE,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (store_id, contact_id) REFERENCES marketing.contact (store_id, id)
);
CREATE INDEX marketing_delivery_due ON marketing.delivery (store_id, due_at, id) WHERE status='queued';
CREATE INDEX marketing_delivery_history ON marketing.delivery (store_id, created_at DESC);
CREATE INDEX marketing_delivery_broadcast ON marketing.delivery (broadcast_id) WHERE broadcast_id IS NOT NULL;

CREATE TABLE marketing.webhook (
  store_id text NOT NULL REFERENCES public.organization(id),
  id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (store_id, id)
);
