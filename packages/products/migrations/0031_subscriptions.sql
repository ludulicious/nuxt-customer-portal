CREATE TABLE products.subscription (
 id text PRIMARY KEY,
 organization_id text NOT NULL REFERENCES public.organization(id),
 mode text NOT NULL CHECK(mode IN ('sandbox','live')),
 family text NOT NULL,
 revision integer NOT NULL,
 data jsonb NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(organization_id,mode,family)
);
CREATE INDEX subscription_by_due ON products.subscription(mode,(data->>'end'));
CREATE TABLE products.subscription_event (
 id text PRIMARY KEY,
 subscription_id text NOT NULL REFERENCES products.subscription(id),
 revision integer NOT NULL,
 actor jsonb NOT NULL,
 reason text NOT NULL,
 previous jsonb,
 current_state jsonb NOT NULL,
 pending text[] NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(subscription_id,revision)
);
CREATE INDEX subscription_delivery ON products.subscription_event(created_at) WHERE cardinality(pending)>0;
