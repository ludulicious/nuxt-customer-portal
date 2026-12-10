ALTER TABLE marketing.signup_form
  ADD COLUMN questions jsonb NOT NULL DEFAULT '[]';

ALTER TABLE marketing.signup_workflow_trigger
  ADD COLUMN condition jsonb;

ALTER TABLE marketing.topic_invitation
  ADD COLUMN signup_answers jsonb;

ALTER TABLE marketing.delivery
  ADD COLUMN segment_id text,
  ADD FOREIGN KEY (store_id, segment_id) REFERENCES marketing.segment (store_id, id),
  ADD CONSTRAINT delivery_segment_check CHECK (
    segment_id IS NULL OR (kind='workflow' AND enrollment_id IS NOT NULL AND step IS NOT NULL)
  );
