ALTER TABLE "portal_email_settings"
  ADD COLUMN IF NOT EXISTS "smtp_host" text,
  ADD COLUMN IF NOT EXISTS "smtp_port" integer,
  ADD COLUMN IF NOT EXISTS "smtp_security" text,
  ADD COLUMN IF NOT EXISTS "smtp_username" text,
  ADD COLUMN IF NOT EXISTS "encrypted_smtp_password" text;
