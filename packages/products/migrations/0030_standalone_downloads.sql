ALTER TABLE products.asset ADD COLUMN store_id text REFERENCES public.organization(id),
  ALTER COLUMN product_id DROP NOT NULL,
  ADD CONSTRAINT asset_file_owner CHECK ((product_id IS NOT NULL AND store_id IS NULL)
    OR (product_id IS NULL AND store_id IS NOT NULL AND visibility='private'));
CREATE INDEX standalone_downloads_by_store ON products.asset(store_id,name,id) WHERE store_id IS NOT NULL AND ready;
