
-- Auto-link products to locations when inventory_snapshots are created/updated
CREATE OR REPLACE FUNCTION public.auto_link_location_product_snapshot()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  INSERT INTO public.location_products (location_id, product_id)
  VALUES (NEW.location_id, NEW.product_id)
  ON CONFLICT (location_id, product_id) DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_auto_link_location_product_snapshot
  AFTER INSERT OR UPDATE ON public.inventory_snapshots
  FOR EACH ROW
  EXECUTE FUNCTION public.auto_link_location_product_snapshot();

-- Auto-link products to locations when delivery_requests are created
CREATE OR REPLACE FUNCTION public.auto_link_location_product_delivery()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  INSERT INTO public.location_products (location_id, product_id)
  VALUES (NEW.location_id, NEW.product_id)
  ON CONFLICT (location_id, product_id) DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_auto_link_location_product_delivery
  AFTER INSERT ON public.delivery_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.auto_link_location_product_delivery();
