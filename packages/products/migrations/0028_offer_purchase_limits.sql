ALTER TABLE products.offer
 ADD COLUMN max_purchases integer CONSTRAINT offer_max_purchases_valid CHECK (max_purchases > 0),
 ADD COLUMN purchase_limit_started_at timestamptz;

CREATE TABLE products.offer_purchase (
 offer_id text NOT NULL REFERENCES products.offer(id),
 order_id text NOT NULL REFERENCES products.orders(id),
 mode text NOT NULL CONSTRAINT offer_purchase_mode_valid CHECK (mode IN ('sandbox','live')),
 state text NOT NULL DEFAULT 'reserved' CONSTRAINT offer_purchase_state_valid CHECK (state IN ('reserved','consumed','released')),
 expires_at timestamptz,
 consumed_at timestamptz,
 PRIMARY KEY (offer_id,order_id)
);
CREATE INDEX offer_purchase_usage ON products.offer_purchase(offer_id,mode,state);
CREATE INDEX offer_purchase_expiry ON products.offer_purchase(expires_at) WHERE state='reserved';

-- Keep permanent usage even when a completed order is later refunded or cancelled.
-- A database trigger covers all payment, sandbox, and planning status transitions.
CREATE FUNCTION products.track_offer_purchase_status() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.status IN ('paid','accepted') THEN
  UPDATE products.offer_purchase SET state='consumed',consumed_at=COALESCE(consumed_at,now())
   WHERE order_id=NEW.id AND state<>'consumed';
 ELSIF NEW.status IN ('failed','expired') THEN
  UPDATE products.offer_purchase SET state='released'
   WHERE order_id=NEW.id AND state='reserved';
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER offer_purchase_order_status AFTER UPDATE OF status ON products.orders
 FOR EACH ROW EXECUTE FUNCTION products.track_offer_purchase_status();
