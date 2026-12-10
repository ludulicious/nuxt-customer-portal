CREATE TABLE marketing.email_layout (
  store_id text NOT NULL REFERENCES public.organization(id),
  kind text NOT NULL CHECK (kind IN ('download', 'newsletter', 'appointment')),
  html text,
  revision integer NOT NULL,
  PRIMARY KEY (store_id, kind)
);
