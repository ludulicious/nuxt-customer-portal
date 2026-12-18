CREATE TABLE products.subscription_notice (
 id text PRIMARY KEY, subscription_id text NOT NULL REFERENCES products.subscription(id),
 created_at timestamptz NOT NULL DEFAULT now()
);
