
CREATE OR REPLACE FUNCTION public.auto_link_product_to_storage_group_members()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  INSERT INTO public.location_products (location_id, product_id)
  SELECT sgm.location_id, NEW.product_id
  FROM public.storage_group_members sgm
  WHERE sgm.storage_group_id IN (
    SELECT storage_group_id
    FROM public.storage_group_members
    WHERE location_id = NEW.location_id
  )
  AND sgm.location_id != NEW.location_id
  ON CONFLICT (location_id, product_id) DO NOTHING;
  
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_auto_link_storage_group_products
AFTER INSERT ON public.location_products
FOR EACH ROW
EXECUTE FUNCTION public.auto_link_product_to_storage_group_members();
