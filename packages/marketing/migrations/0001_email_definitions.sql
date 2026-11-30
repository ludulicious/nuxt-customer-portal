CREATE TABLE marketing.email_definition (
  id text PRIMARY KEY,
  store_id text NOT NULL REFERENCES public.organization(id),
  name text NOT NULL,
  revision integer NOT NULL DEFAULT 1,
  copy jsonb NOT NULL
);
CREATE UNIQUE INDEX marketing_email_definition_name ON marketing.email_definition (store_id, lower(name));

-- Give each editable workflow step a library entry while preserving its published copy.
-- Older workflow versions and queued deliveries retain their original plain text.
WITH legacy AS (
  SELECT w.id AS workflow_id, w.store_id, v.revision, item.step, item.position,
    gen_random_uuid()::text AS email_id,
    CASE WHEN length(w.name) <= 106
      THEN w.name || ' · Email ' || item.position
      ELSE left(w.name, 70) || ' · ' || item.position || ' · ' || w.id
    END AS email_name
  FROM marketing.workflow w
  JOIN marketing.workflow_version v ON v.workflow_id = w.id AND v.revision = w.revision
  CROSS JOIN LATERAL jsonb_array_elements(v.steps) WITH ORDINALITY AS item(step, position)
), inserted AS (
  INSERT INTO marketing.email_definition (id, store_id, name, copy)
  SELECT email_id, store_id, email_name, step->'copy' FROM legacy
  RETURNING id
), updated AS (
  SELECT legacy.workflow_id, legacy.revision,
    jsonb_agg(step || jsonb_build_object('action', jsonb_build_object('type', 'email', 'emailId', email_id))
      ORDER BY position) AS steps
  FROM legacy JOIN inserted ON inserted.id = legacy.email_id
  GROUP BY legacy.workflow_id, legacy.revision
)
UPDATE marketing.workflow_version version SET steps = updated.steps
FROM updated WHERE version.workflow_id = updated.workflow_id AND version.revision = updated.revision;
