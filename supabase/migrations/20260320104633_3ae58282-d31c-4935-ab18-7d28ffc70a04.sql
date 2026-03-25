
CREATE OR REPLACE FUNCTION public.recalculate_inventory_balances()
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _result json;
BEGIN
  -- Only admins can run this
  IF NOT has_role(auth.uid(), 'admin'::app_role) THEN
    RAISE EXCEPTION 'Only admins can recalculate balances';
  END IF;

  -- Clear existing balances
  DELETE FROM inventory_balances;

  -- Rebuild from movements, applying multi-level pack conversions
  -- For each movement, resolve supplier_unit through the conversion chain
  WITH resolved_movements AS (
    SELECT
      m.location_id,
      m.product_id,
      m.qty AS original_qty,
      m.unit_cost AS original_unit_cost,
      m.supplier_qty,
      m.supplier_unit,
      u.code AS unit_code,
      -- If supplier_qty and supplier_unit exist, we can re-derive
      -- Otherwise use the already-stored qty
      CASE
        WHEN m.supplier_qty IS NOT NULL AND m.supplier_unit IS NOT NULL THEN
          -- Re-resolve: walk the conversion chain for this product
          (SELECT COALESCE(
            (
              WITH RECURSIVE chain AS (
                SELECT 
                  m.supplier_unit AS current_unit,
                  m.supplier_qty AS current_qty,
                  0 AS depth
                UNION ALL
                SELECT
                  ppc.base_unit,
                  chain.current_qty * ppc.quantity_per_pack,
                  chain.depth + 1
                FROM chain
                JOIN product_pack_conversions ppc 
                  ON ppc.product_id = m.product_id
                  AND lower(ppc.normalized_unit) = lower(chain.current_unit)
                  AND ppc.is_active = true
                  AND ppc.supplier_id IS NULL
                WHERE chain.depth < 10
                  AND lower(chain.current_unit) NOT IN ('kg', 'g', 'liter', 'ml', 'pcs')
              )
              SELECT current_qty FROM chain ORDER BY depth DESC LIMIT 1
            ),
            m.qty
          ))
        ELSE m.qty
      END AS resolved_qty
    FROM inventory_movements m
    LEFT JOIN units u ON u.id = m.unit_id
  ),
  aggregated AS (
    SELECT
      location_id,
      product_id,
      SUM(resolved_qty) AS total_qty,
      -- Weighted average unit cost
      CASE 
        WHEN SUM(resolved_qty) FILTER (WHERE resolved_qty > 0) > 0 THEN
          SUM(original_unit_cost * original_qty) FILTER (WHERE original_unit_cost IS NOT NULL AND original_qty > 0) 
          / NULLIF(SUM(original_qty) FILTER (WHERE original_unit_cost IS NOT NULL AND original_qty > 0), 0)
        ELSE NULL
      END AS avg_cost
    FROM resolved_movements
    GROUP BY location_id, product_id
  )
  INSERT INTO inventory_balances (location_id, product_id, qty_on_hand, avg_unit_cost, updated_at)
  SELECT location_id, product_id, total_qty, avg_cost, now()
  FROM aggregated
  WHERE total_qty != 0;

  SELECT json_build_object(
    'recalculated_products', (SELECT count(*) FROM inventory_balances)
  ) INTO _result;

  RETURN _result;
END;
$$;
