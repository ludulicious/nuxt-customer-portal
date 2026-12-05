CREATE TABLE marketing.workflow_checkout_trigger (
  store_id text NOT NULL,
  workflow_id text NOT NULL,
  form_id text NOT NULL,
  question_id text NOT NULL,
  PRIMARY KEY (workflow_id, form_id, question_id),
  FOREIGN KEY (store_id, workflow_id) REFERENCES marketing.workflow (store_id, id) ON DELETE CASCADE,
  FOREIGN KEY (store_id, form_id) REFERENCES products.checkout_form (store_id, id)
);
CREATE INDEX marketing_workflow_checkout_trigger_lookup
  ON marketing.workflow_checkout_trigger (store_id, form_id, question_id);

-- Convert each existing signup into a question and move the workflow link to the workflow.
WITH legacy AS MATERIALIZED (
  SELECT id AS form_id, store_id, gen_random_uuid()::text AS question_id, definition->'marketing' AS signup
  FROM products.checkout_form
  WHERE jsonb_typeof(definition->'marketing') = 'object'
), migrated AS (
  UPDATE products.checkout_form f
  SET definition = jsonb_set(f.definition - 'marketing', '{questions}',
        f.definition->'questions' || jsonb_build_array(jsonb_build_object(
          'id', legacy.question_id,
          'type', 'marketing',
          'label', legacy.signup->'wording',
          'required', false,
          'segmentId', legacy.signup->'segmentId'
        ))),
      revision = f.revision + 1,
      updated_at = now()
  FROM legacy
  WHERE f.id = legacy.form_id
  RETURNING legacy.store_id, legacy.form_id, legacy.question_id, legacy.signup->>'workflowId' AS workflow_id
)
INSERT INTO marketing.workflow_checkout_trigger (store_id, workflow_id, form_id, question_id)
SELECT m.store_id, m.workflow_id, m.form_id, m.question_id
FROM migrated m
JOIN marketing.workflow w ON w.store_id = m.store_id AND w.id = m.workflow_id;

-- Keep older consent evidence and allow separate records for answers on the same order.
ALTER TABLE marketing.source
  ADD COLUMN question_id text NOT NULL DEFAULT '',
  ADD COLUMN workflow_ids text[] NOT NULL DEFAULT '{}';

UPDATE marketing.source SET workflow_ids = ARRAY[workflow_id] WHERE workflow_id IS NOT NULL;

ALTER TABLE marketing.source
  DROP CONSTRAINT source_pkey,
  ADD PRIMARY KEY (order_id, question_id),
  DROP COLUMN workflow_id;
