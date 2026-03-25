
-- Update reversal trigger to match both 'invoice' and 'purchase' reference_types
CREATE OR REPLACE FUNCTION public.reverse_purchase_inventory()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
BEGIN
  -- Subtract the movement quantities from inventory_balances
  UPDATE inventory_balances ib
  SET 
    qty_on_hand = ib.qty_on_hand - im.qty,
    updated_at = now()
  FROM inventory_movements im
  WHERE im.reference_type IN ('purchase', 'invoice')
    AND im.reference_id = OLD.id
    AND ib.location_id = im.location_id
    AND ib.product_id = im.product_id;

  -- Delete the movements themselves
  DELETE FROM inventory_movements
  WHERE reference_type IN ('purchase', 'invoice')
    AND reference_id = OLD.id;

  RETURN OLD;
END;
$$;
