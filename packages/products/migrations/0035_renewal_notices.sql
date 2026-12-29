-- Older keys also cover trials and usage alerts. Do not infer their purpose.
ALTER TABLE products.subscription_notice
  ADD COLUMN renewal_at timestamptz,
  ADD COLUMN renewal_kind text CHECK (renewal_kind IN ('failure','reminder','final','free','suspended'));

CREATE INDEX subscription_notice_renewal
  ON products.subscription_notice(subscription_id, renewal_at) WHERE renewal_at IS NOT NULL;
