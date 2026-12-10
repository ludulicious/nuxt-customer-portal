ALTER TABLE marketing.workflow
  ADD COLUMN archived_at timestamptz,
  ADD CONSTRAINT workflow_archive_check CHECK (archived_at IS NULL OR paused);
