CREATE TABLE marketing.email_artwork (
  id text PRIMARY KEY, store_id text NOT NULL REFERENCES public.organization(id),
  name text NOT NULL, image text NOT NULL,
  UNIQUE (store_id,id)
);
CREATE TABLE marketing.template_style (
  store_id text PRIMARY KEY REFERENCES public.organization(id), style jsonb NOT NULL
);
