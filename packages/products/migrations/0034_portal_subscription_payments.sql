-- A successful payment belongs to exactly one revision, even if later revisions
-- retain the same invoice ID. Keep the payment key for retries and credit notes.
ALTER TABLE products.subscription_event
  ADD COLUMN payment_id text UNIQUE,
  ADD COLUMN receipt jsonb,
  ADD CONSTRAINT subscription_payment_pair CHECK ((payment_id IS NULL) = (receipt IS NULL));

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM products.subscription s WHERE s.mode='live' AND (
      (s.data ? 'billing' AND NOT (s.data->'billing' ? 'portal'))
      OR EXISTS (SELECT 1 FROM products.subscription_invoice i WHERE i.subscription_id=s.id AND left(i.id,3)<>'pi_')
      OR EXISTS (SELECT 1 FROM products.subscription_event e WHERE e.subscription_id=s.id AND
        (e.current_state ? 'billing' AND NOT (e.current_state->'billing' ? 'portal')))
    )
  ) THEN
    RAISE EXCEPTION 'Reconcile existing live Stripe Billing agreements and archive their invoice history before upgrading';
  END IF;
END $$;

UPDATE products.subscription_event e SET payment_id=i.id, receipt=i.data
FROM products.subscription_invoice i
WHERE left(i.id,3)='pi_' AND e.id=(
  SELECT first_event.id FROM products.subscription_event first_event
  WHERE first_event.subscription_id=i.subscription_id
    AND (first_event.current_state#>>'{billing,portal,invoiceId}'=i.data->>'id'
      OR (i.data->>'url' IS NULL AND first_event.previous#>>'{billing,portal,intent}'=i.id
          AND first_event.current_state->>'status'='active' AND first_event.current_state#>>'{billing,portal,intent}' IS NULL))
  ORDER BY first_event.revision LIMIT 1
);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM products.subscription_invoice i
    WHERE left(i.id,3)='pi_'
      AND NOT EXISTS (SELECT 1 FROM products.subscription_event e WHERE e.payment_id=i.id)
  ) THEN
    RAISE EXCEPTION 'Unmatched portal payment. Payment migration aborted';
  END IF;
END $$;

-- A sandbox family can have both an old cancelled agreement and a new one.
-- Delete just the old revisions, including the final cancellation snapshot.
CREATE TEMP TABLE retired_billing_events ON COMMIT DROP AS
SELECT e.subscription_id, e.revision
FROM products.subscription_event e JOIN products.subscription s ON s.id=e.subscription_id
WHERE s.mode='sandbox' AND (
  (e.current_state ? 'billing' AND NOT (e.current_state->'billing' ? 'portal'))
  OR (e.previous ? 'billing' AND NOT (e.previous->'billing' ? 'portal') AND NOT (e.current_state ? 'billing'))
);

UPDATE products.subscription_event e SET previous=NULL FROM retired_billing_events r
WHERE e.subscription_id=r.subscription_id AND e.revision=r.revision+1;
DELETE FROM products.subscription_event e USING retired_billing_events r
WHERE e.subscription_id=r.subscription_id AND e.revision=r.revision;

DROP TABLE products.subscription_invoice;
DROP INDEX products.subscription_remote;

DELETE FROM products.subscription_notice n USING retired_billing_events r
WHERE n.subscription_id=r.subscription_id AND NOT EXISTS (
  SELECT 1 FROM products.subscription_event e WHERE e.subscription_id=n.subscription_id
);
DELETE FROM products.subscription s USING retired_billing_events r
WHERE s.id=r.subscription_id AND s.revision=r.revision AND s.data->>'status'<>'free'
  AND NOT EXISTS (SELECT 1 FROM products.subscription_event e WHERE e.subscription_id=s.id);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM products.subscription WHERE data ? 'billing' AND NOT (data->'billing' ? 'portal')) THEN
    RAISE EXCEPTION 'Unresolved Stripe Billing agreement. Payment migration aborted';
  END IF;
END $$;
