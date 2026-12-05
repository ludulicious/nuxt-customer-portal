CREATE TABLE products.checkout_form (
  id text PRIMARY KEY,
  store_id text NOT NULL REFERENCES public.organization(id),
  name text NOT NULL,
  definition jsonb NOT NULL,
  revision integer NOT NULL DEFAULT 1,
  archived boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX checkout_form_store_name ON products.checkout_form (store_id, lower(name));
CREATE UNIQUE INDEX checkout_form_store_id ON products.checkout_form (store_id, id);

ALTER TABLE products.product ADD COLUMN checkout_form_id text;
ALTER TABLE products.product ADD CONSTRAINT product_checkout_form_fk
  FOREIGN KEY (store_id, checkout_form_id) REFERENCES products.checkout_form (store_id, id);
CREATE INDEX product_checkout_form_idx ON products.product (checkout_form_id);

ALTER TABLE products.offer
  ADD COLUMN checkout_form_mode text NOT NULL DEFAULT 'inherit',
  ADD COLUMN checkout_form_id text REFERENCES products.checkout_form (id),
  ADD CONSTRAINT offer_checkout_form_mode_check CHECK (
    (checkout_form_mode IN ('inherit', 'none') AND checkout_form_id IS NULL)
    OR (checkout_form_mode = 'replace' AND checkout_form_id IS NOT NULL)
  );
CREATE INDEX offer_checkout_form_idx ON products.offer (checkout_form_id);

CREATE INDEX checkout_consent_order_idx ON products.orders (store_id, created_at, id)
  WHERE status IN ('paid', 'accepted')
    AND snapshot->>'storeMode' = 'live' AND snapshot->'checkoutForm' ? 'consent';
CREATE INDEX checkout_customer_email_idx ON products.orders (store_id, email)
  WHERE status IN ('paid', 'accepted') AND total > 0 AND snapshot->>'storeMode' = 'live';
