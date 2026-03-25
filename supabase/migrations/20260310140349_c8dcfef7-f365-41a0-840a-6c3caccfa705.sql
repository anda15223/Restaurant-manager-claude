
CREATE OR REPLACE FUNCTION public.sync_supplier_code_to_product()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  -- When a line item is matched to a product and has a supplier_product_code,
  -- copy it to the product's supplier_code if not already set
  IF NEW.final_product_id IS NOT NULL 
     AND NEW.supplier_product_code IS NOT NULL 
     AND NEW.supplier_product_code != '' THEN
    UPDATE public.products
    SET supplier_code = NEW.supplier_product_code
    WHERE id = NEW.final_product_id
      AND (supplier_code IS NULL OR supplier_code = '');
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_sync_supplier_code
AFTER INSERT OR UPDATE OF final_product_id, supplier_product_code
ON public.purchase_line_items
FOR EACH ROW
EXECUTE FUNCTION public.sync_supplier_code_to_product();
