ALTER TABLE marketing.workflow
  ADD COLUMN kind text NOT NULL DEFAULT 'checkout' CHECK (kind IN ('checkout','appointment')),
  ADD COLUMN activated_at timestamptz;

ALTER TABLE marketing.workflow_version
  ADD COLUMN appointment_trigger jsonb,
  ADD COLUMN published_at timestamptz NOT NULL DEFAULT now(),
  ADD CHECK (appointment_trigger IS NULL OR purpose_id IS NULL);

ALTER TABLE marketing.email_definition
  ADD COLUMN kind text NOT NULL DEFAULT 'marketing' CHECK (kind IN ('marketing','appointment'));

-- Planning is optional. Appointment IDs are scoped and checked against Planning at delivery.
CREATE TABLE marketing.appointment_run (
  id text PRIMARY KEY,
  store_id text NOT NULL,
  workflow_id text NOT NULL,
  revision integer NOT NULL,
  appointment_id uuid NOT NULL,
  email text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workflow_id, appointment_id),
  FOREIGN KEY (store_id, workflow_id) REFERENCES marketing.workflow (store_id, id),
  FOREIGN KEY (workflow_id, revision) REFERENCES marketing.workflow_version (workflow_id, revision)
);

CREATE TABLE marketing.appointment_delivery (
  id text PRIMARY KEY,
  run_id text NOT NULL REFERENCES marketing.appointment_run(id),
  step integer NOT NULL,
  reservation_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','accepted','failed','skipped')),
  available_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0,
  first_attempt_at timestamptz,
  payload jsonb,
  provider_id text UNIQUE,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (run_id, step)
);
CREATE INDEX marketing_appointment_run_store ON marketing.appointment_run (store_id, id);
CREATE INDEX marketing_appointment_delivery_work ON marketing.appointment_delivery (available_at, id)
  WHERE status='queued' OR (status='skipped' AND error='past_due');

-- Subtract calendar days in the appointment timezone and hours/minutes as elapsed time.
CREATE FUNCTION marketing.appointment_reminder_due(
  starts_at timestamptz, timezone_name text, days integer, hours integer, minutes integer
) RETURNS timestamptz LANGUAGE sql STABLE STRICT AS $$
  SELECT (CASE WHEN days=0 THEN starts_at
    ELSE ((starts_at AT TIME ZONE timezone_name) - make_interval(days => days)) AT TIME ZONE timezone_name
    END) - make_interval(hours => hours, mins => minutes)
$$;
