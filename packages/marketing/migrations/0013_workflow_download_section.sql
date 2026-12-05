ALTER TABLE marketing.workflow
  ADD COLUMN in_download_section boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT workflow_download_section_check CHECK (NOT in_download_section OR kind='checkout');
