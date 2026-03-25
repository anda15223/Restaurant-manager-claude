
DELETE FROM public.inventory_snapshots a
USING public.inventory_snapshots b
WHERE a.location_id = b.location_id
  AND a.product_id = b.product_id
  AND a.date = b.date
  AND a.created_at < b.created_at;

ALTER TABLE public.inventory_snapshots
  ADD CONSTRAINT inventory_snapshots_location_product_date_unique
  UNIQUE (location_id, product_id, date);

CREATE POLICY "Users can update own location snapshots"
  ON public.inventory_snapshots FOR UPDATE
  TO authenticated
  USING (user_has_location_id_access(auth.uid(), location_id));

CREATE OR REPLACE FUNCTION public.upsert_inventory_snapshot(
  _location_id uuid,
  _product_id uuid,
  _date date,
  _zone text,
  _qty numeric,
  _counted_by uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _existing RECORD;
BEGIN
  SELECT * INTO _existing
  FROM public.inventory_snapshots
  WHERE location_id = _location_id
    AND product_id = _product_id
    AND date = _date;

  IF _existing IS NULL THEN
    INSERT INTO public.inventory_snapshots (location_id, product_id, date, counted_by, restaurant_qty, storage_qty, quantity)
    VALUES (
      _location_id, _product_id, _date, _counted_by,
      CASE WHEN _zone = 'shop' THEN _qty ELSE 0 END,
      CASE WHEN _zone = 'storage' THEN _qty ELSE 0 END,
      _qty
    );
  ELSE
    UPDATE public.inventory_snapshots
    SET
      restaurant_qty = CASE WHEN _zone = 'shop' THEN _qty ELSE COALESCE(_existing.restaurant_qty, 0) END,
      storage_qty = CASE WHEN _zone = 'storage' THEN _qty ELSE COALESCE(_existing.storage_qty, 0) END,
      quantity = CASE WHEN _zone = 'shop' THEN _qty ELSE COALESCE(_existing.restaurant_qty, 0) END
               + CASE WHEN _zone = 'storage' THEN _qty ELSE COALESCE(_existing.storage_qty, 0) END,
      counted_by = _counted_by
    WHERE id = _existing.id;
  END IF;
END;
$$;
