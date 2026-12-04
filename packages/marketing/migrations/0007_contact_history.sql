CREATE TABLE marketing.consent_event (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  store_id text NOT NULL,
  contact_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('confirmed','withdrawn','suppressed')),
  method text NOT NULL CHECK (method IN ('checkout','invitation','unsubscribe-page','email-client','preferences','admin','bounce','complaint','provider','legacy')),
  topic_label text,
  actor_id text REFERENCES public."user"(id) ON DELETE SET NULL,
  occurred_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  FOREIGN KEY (store_id, contact_id) REFERENCES marketing.contact (store_id, id)
);
CREATE INDEX marketing_consent_event_contact ON marketing.consent_event (store_id, contact_id, occurred_at DESC);

-- Older records retain their known dates. Their exact channels were not recorded.
INSERT INTO marketing.consent_event(store_id,contact_id,kind,method,topic_label,occurred_at)
SELECT p.store_id,p.contact_id,e.kind,'legacy',t.name,e.occurred_at
FROM marketing.permission p JOIN marketing.purpose t ON t.id=p.purpose_id
CROSS JOIN LATERAL (VALUES ('confirmed', p.granted_at), ('withdrawn', p.withdrawn_at)) e(kind, occurred_at)
WHERE e.occurred_at IS NOT NULL;

INSERT INTO marketing.consent_event(store_id,contact_id,kind,method,occurred_at)
SELECT store_id,id,CASE WHEN status='suppressed' THEN 'suppressed' ELSE 'withdrawn' END,'legacy',withdrawn_at
FROM marketing.contact WHERE withdrawn_at IS NOT NULL;

ALTER TABLE marketing.enrollment ADD COLUMN started_at timestamptz;
UPDATE marketing.enrollment e SET started_at=d.first_step FROM (
  SELECT enrollment_id,min(created_at) AS first_step FROM marketing.delivery GROUP BY enrollment_id
) d WHERE d.enrollment_id=e.id;
ALTER TABLE marketing.enrollment ALTER COLUMN started_at SET DEFAULT now();
