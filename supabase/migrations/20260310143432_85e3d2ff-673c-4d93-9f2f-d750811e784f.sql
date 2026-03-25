
CREATE OR REPLACE FUNCTION public.sync_supplier_code_to_product()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.final_product_id IS NOT NULL THEN
    -- Sync supplier_product_code if available
    IF NEW.supplier_product_code IS NOT NULL AND NEW.supplier_product_code != '' THEN
      UPDATE public.products
      SET supplier_code = NEW.supplier_product_code
      WHERE id = NEW.final_product_id
        AND (supplier_code IS NULL OR supplier_code = '');
    END IF;
    -- Sync unit as base_unit if available
    IF NEW.unit IS NOT NULL AND NEW.unit != '' THEN
      UPDATE public.products
      SET base_unit = NEW.unit
      WHERE id = NEW.final_product_id
        AND (base_unit IS NULL OR base_unit = '');
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- Also fire on unit changes
DROP TRIGGER IF EXISTS trg_sync_supplier_code ON public.purchase_line_items;
CREATE TRIGGER trg_sync_supplier_code
AFTER INSERT OR UPDATE OF final_product_id, supplier_product_code, unit
ON public.purchase_line_items
FOR EACH ROW
EXECUTE FUNCTION public.sync_supplier_code_to_product();
