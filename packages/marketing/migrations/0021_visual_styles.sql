CREATE TABLE IF NOT EXISTS marketing.visual_style (
  id text PRIMARY KEY,
  store_id text NOT NULL REFERENCES public.organization(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  base_layout text NOT NULL DEFAULT 'newsletter' CHECK (base_layout IN ('download', 'newsletter', 'appointment')),
  html text NOT NULL,
  accent text CHECK (accent IS NULL OR accent ~ '^#[0-9a-fA-F]{6}$'),
  signature text NOT NULL DEFAULT '',
  fields jsonb NOT NULL DEFAULT '[]'::jsonb,
  built_in_role text CHECK (built_in_role IS NULL OR built_in_role IN ('download', 'newsletter', 'appointment')),
  archived_at timestamptz,
  deleted_at timestamptz,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS marketing_visual_style_name
  ON marketing.visual_style (store_id, lower(name))
  WHERE archived_at IS NULL AND deleted_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS marketing_visual_style_built_in
  ON marketing.visual_style (store_id, built_in_role)
  WHERE built_in_role IS NOT NULL;
