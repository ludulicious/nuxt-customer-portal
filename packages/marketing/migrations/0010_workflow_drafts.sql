ALTER TABLE marketing.workflow
  ADD COLUMN draft jsonb,
  ADD CONSTRAINT workflow_draft_check CHECK (
    (draft IS NULL AND revision > 0) OR
    (draft IS NOT NULL AND revision = 0 AND paused AND activated_at IS NULL)
  );
