ALTER TABLE marketing.settings
  ADD COLUMN IF NOT EXISTS provider text NOT NULL DEFAULT 'resend' CHECK (provider IN ('resend', 'smtp')),
  ALTER COLUMN api_key DROP NOT NULL,
  ALTER COLUMN webhook_secret DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS smtp_host text,
  ADD COLUMN IF NOT EXISTS smtp_port integer,
  ADD COLUMN IF NOT EXISTS smtp_security text CHECK (smtp_security IS NULL OR smtp_security IN ('STARTTLS', 'TLS', 'NONE')),
  ADD COLUMN IF NOT EXISTS smtp_username text,
  ADD COLUMN IF NOT EXISTS smtp_password text;
