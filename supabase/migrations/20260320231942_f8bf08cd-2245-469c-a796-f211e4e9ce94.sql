
CREATE OR REPLACE FUNCTION public.merge_products(_keeper_id uuid, _loser_id uuid)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _result json;
  _updates int := 0;
  _count int;
BEGIN
  -- Only admins can merge
  IF NOT has_role(auth.uid(), 'admin'::app_role) THEN
    RAISE EXCEPTION 'Only admins can merge products';
  END IF;

  -- Verify both products exist
  IF NOT EXISTS (SELECT 1 FROM products WHERE id = _keeper_id) THEN
    RAISE EXCEPTION 'Keeper product not found';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM products WHERE id = _loser_id) THEN
    RAISE EXCEPTION 'Loser product not found';
  END IF;

  -- 1. purchase_line_items: detected_product_id
  UPDATE purchase_line_items SET detected_product_id = _keeper_id WHERE detected_product_id = _loser_id;
  GET DIAGNOSTICS _count = ROW_COUNT; _updates := _updates + _count;

  -- 2. purchase_line_items: final_product_id
  UPDATE purchase_line_items SET final_product_id = _keeper_id WHERE final_product_id = _loser_id;
  GET DIAGNOSTICS _count = ROW_COUNT; _updates := _updates + _count;

  -- 3. inventory_lines: detected_product_id
  UPDATE inventory_lines SET detected_product_id = _keeper_id WHERE detected_product_id = _loser_id;
  GET DIAGNOSTICS _count = ROW_COUNT; _updates := _updates + _count;

  -- 4. inventory_lines: final_product_id
  UPDATE inventory_lines SET final_product_id = _keeper_id WHERE final_product_id = _loser_id;
  GET DIAGNOSTICS _count = ROW_COUNT; _updates := _updates + _count;

  -- 5. inventory_movements
  UPDATE inventory_movements SET product_id = _keeper_id WHERE product_id = _loser_id;
  GET DIAGNOSTICS _count = ROW_COUNT; _updates := _updates + _count;

  -- 6. inventory_balances (merge quantities)
  UPDATE inventory_balances SET product_id = _keeper_id 
  WHERE product_id = _loser_id 
    AND NOT EXISTS (SELECT 1 FROM inventory_balances WHERE product_id = _keeper_id AND location_id = inventory_balances.location_id);
  GET DIAGNOSTICS _count = ROW_COUNT; _updates := _updates + _count;
  
  -- For locations that already have the keeper, add loser qty
  UPDATE inventory_balances ib_keeper
  SET qty_on_hand = ib_keeper.qty_on_hand + ib_loser.qty_on_hand
  FROM inventory_balances ib_loser
  WHERE ib_loser.product_id = _loser_id
    AND ib_keeper.product_id = _keeper_id
    AND ib_keeper.location_id = ib_loser.location_id;
  DELETE FROM inventory_balances WHERE product_id = _loser_id;

  -- 7. inventory_snapshots
  UPDATE inventory_snapshots SET product_id = _keeper_id WHERE product_id = _loser_id
    AND NOT EXISTS (SELECT 1 FROM inventory_snapshots s2 WHERE s2.product_id = _keeper_id AND s2.location_id = inventory_snapshots.location_id AND s2.date = inventory_snapshots.date);
  DELETE FROM inventory_snapshots WHERE product_id = _loser_id;
  GET DIAGNOSTICS _count = ROW_COUNT; _updates := _updates + _count;

  -- 8. product_aliases: move aliases to keeper
  UPDATE product_aliases SET product_id = _keeper_id WHERE product_id = _loser_id;
  GET DIAGNOSTICS _count = ROW_COUNT; _updates := _updates + _count;

  -- Add the loser's name as an alias of the keeper
  INSERT INTO product_aliases (alias_name, product_id, alias_type, is_verified)
  VALUES ((SELECT name FROM products WHERE id = _loser_id), _keeper_id, 'manual', true)
  ON CONFLICT DO NOTHING;

  -- 9. product_pack_conversions
  UPDATE product_pack_conversions SET product_id = _keeper_id WHERE product_id = _loser_id
    AND NOT EXISTS (SELECT 1 FROM product_pack_conversions p2 WHERE p2.product_id = _keeper_id AND p2.normalized_unit = product_pack_conversions.normalized_unit);
  DELETE FROM product_pack_conversions WHERE product_id = _loser_id;

  -- 10. unit_conversions
  UPDATE unit_conversions SET product_id = _keeper_id WHERE product_id = _loser_id
    AND NOT EXISTS (SELECT 1 FROM unit_conversions u2 WHERE u2.product_id = _keeper_id AND u2.from_unit = unit_conversions.from_unit AND u2.to_unit = unit_conversions.to_unit);
  DELETE FROM unit_conversions WHERE product_id = _loser_id;

  -- 11. location_products
  UPDATE location_products SET product_id = _keeper_id WHERE product_id = _loser_id
    AND NOT EXISTS (SELECT 1 FROM location_products lp2 WHERE lp2.product_id = _keeper_id AND lp2.location_id = location_products.location_id);
  DELETE FROM location_products WHERE product_id = _loser_id;

  -- 12. delivery_requests
  UPDATE delivery_requests SET product_id = _keeper_id WHERE product_id = _loser_id;
  GET DIAGNOSTICS _count = ROW_COUNT; _updates := _updates + _count;

  -- 13. delivery_execution
  UPDATE delivery_execution SET product_id = _keeper_id WHERE product_id = _loser_id;
  GET DIAGNOSTICS _count = ROW_COUNT; _updates := _updates + _count;

  -- 14. recipe_ingredients
  UPDATE recipe_ingredients SET product_id = _keeper_id WHERE product_id = _loser_id;
  GET DIAGNOSTICS _count = ROW_COUNT; _updates := _updates + _count;

  -- 15. supplier_product_map
  UPDATE supplier_product_map SET inventory_product_id = _keeper_id WHERE inventory_product_id = _loser_id
    AND NOT EXISTS (SELECT 1 FROM supplier_product_map s2 WHERE s2.inventory_product_id = _keeper_id AND s2.supplier_id = supplier_product_map.supplier_id AND s2.supplier_product_code = supplier_product_map.supplier_product_code);
  DELETE FROM supplier_product_map WHERE inventory_product_id = _loser_id;

  -- 16. invoice_product_mapping
  UPDATE invoice_product_mapping SET product_id = _keeper_id WHERE product_id = _loser_id;
  GET DIAGNOSTICS _count = ROW_COUNT; _updates := _updates + _count;

  -- 17. ai_match_suggestions
  UPDATE ai_match_suggestions SET suggested_product_id = _keeper_id WHERE suggested_product_id = _loser_id;
  GET DIAGNOSTICS _count = ROW_COUNT; _updates := _updates + _count;

  -- 18. theoretical_consumption
  UPDATE theoretical_consumption SET product_id = _keeper_id WHERE product_id = _loser_id;
  GET DIAGNOSTICS _count = ROW_COUNT; _updates := _updates + _count;

  -- 19. reconciliation_records
  UPDATE reconciliation_records SET product_id = _keeper_id WHERE product_id = _loser_id;
  GET DIAGNOSTICS _count = ROW_COUNT; _updates := _updates + _count;

  -- 20. shared_count_entries
  UPDATE shared_count_entries SET product_id = _keeper_id WHERE product_id = _loser_id;
  GET DIAGNOSTICS _count = ROW_COUNT; _updates := _updates + _count;

  -- 21. count_allocations
  UPDATE count_allocations SET product_id = _keeper_id WHERE product_id = _loser_id;
  GET DIAGNOSTICS _count = ROW_COUNT; _updates := _updates + _count;

  -- Finally: deactivate the loser
  UPDATE products SET is_active = false, name = name || ' [MERGED→' || (SELECT COALESCE(display_name, name) FROM products WHERE id = _keeper_id) || ']' WHERE id = _loser_id;

  SELECT json_build_object(
    'keeper_id', _keeper_id,
    'loser_id', _loser_id,
    'total_updates', _updates
  ) INTO _result;

  RETURN _result;
END;
$$;
