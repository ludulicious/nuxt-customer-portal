ALTER TABLE products.subscription ADD COLUMN checked_at timestamptz, ADD COLUMN billing_error text;
CREATE UNIQUE INDEX subscription_checkout ON products.subscription ((data->'billing'->>'checkout'));
CREATE UNIQUE INDEX subscription_remote ON products.subscription ((data->'billing'->>'remote'));
CREATE TABLE products.subscription_invoice (
 id text PRIMARY KEY, subscription_id text NOT NULL REFERENCES products.subscription(id),
 remote text NOT NULL, data jsonb NOT NULL, created_at timestamptz NOT NULL
);
CREATE INDEX subscription_invoice_history ON products.subscription_invoice(subscription_id,created_at);
