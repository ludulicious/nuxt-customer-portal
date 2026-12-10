ALTER TABLE marketing.segment
  ADD COLUMN IF NOT EXISTS color text;

ALTER TABLE marketing.segment
  DROP CONSTRAINT IF EXISTS segment_color_check,
  ADD CONSTRAINT segment_color_check CHECK (color IS NULL OR color ~ '^#[0-9a-fA-F]{6}$');

ALTER TABLE marketing.purpose
  ADD COLUMN IF NOT EXISTS color text;

ALTER TABLE marketing.purpose
  DROP CONSTRAINT IF EXISTS purpose_color_check,
  ADD CONSTRAINT purpose_color_check CHECK (color IS NULL OR color ~ '^#[0-9a-fA-F]{6}$');
