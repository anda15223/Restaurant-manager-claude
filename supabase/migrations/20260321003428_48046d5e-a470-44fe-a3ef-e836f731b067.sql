
-- Delete bad inline fixer conversions (BK→1×kg, TRAY→1×kg) for Blåmuslinger
DELETE FROM product_pack_conversions 
WHERE product_id = 'a9add292-b652-465b-b97c-38ae71ef621c' 
  AND normalized_unit IN ('BK', 'TRAY') 
  AND base_unit = 'kg' 
  AND quantity_per_pack = 1;

-- Update recalculate function to try both supplier_unit AND units.code
CREATE OR REPLACE FUNCTION public.recalculate_inventory_balances()
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _result json;
BEGIN
  IF NOT has_role(auth.uid(), 'admin'::app_role) THEN
    RAISE EXCEPTION 'Only admins can recalculate balances';
  END IF;

  DELETE FROM inventory_balances WHERE true;

  WITH resolved_movements AS (
    SELECT
      m.location_id,
      m.product_id,
      m.qty AS original_qty,
      m.unit_cost AS original_unit_cost,
      m.supplier_qty,
      m.supplier_unit,
      u.code AS unit_code,
      CASE
        WHEN m.supplier_qty IS NOT NULL AND m.supplier_unit IS NOT NULL THEN
          COALESCE(
            -- Try 1: resolve via supplier_unit (e.g. KRT, BK)
            (
              WITH RECURSIVE chain AS (
                SELECT
                  m.supplier_unit AS current_unit,
                  m.supplier_qty::numeric AS current_qty,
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
                WHERE chain.depth < 10
                  AND lower(chain.current_unit) NOT IN ('kg', 'g', 'liter', 'ml', 'pcs')
              )
              SELECT current_qty FROM chain 
              WHERE lower(current_unit) IN ('kg', 'g', 'liter', 'ml', 'pcs')
                 OR depth = (SELECT max(depth) FROM chain)
              ORDER BY depth DESC LIMIT 1
            ),
            -- Try 2: resolve via units.code (e.g. carton, tray)
            (
              WITH RECURSIVE chain2 AS (
                SELECT
                  u.code AS current_unit,
                  m.supplier_qty::numeric AS current_qty,
                  0 AS depth
                UNION ALL
                SELECT
                  ppc.base_unit,
                  chain2.current_qty * ppc.quantity_per_pack,
                  chain2.depth + 1
                FROM chain2
                JOIN product_pack_conversions ppc
                  ON ppc.product_id = m.product_id
                  AND lower(ppc.normalized_unit) = lower(chain2.current_unit)
                  AND ppc.is_active = true
                WHERE chain2.depth < 10
                  AND lower(chain2.current_unit) NOT IN ('kg', 'g', 'liter', 'ml', 'pcs')
              )
              SELECT current_qty FROM chain2 
              WHERE lower(current_unit) IN ('kg', 'g', 'liter', 'ml', 'pcs')
                 OR depth = (SELECT max(depth) FROM chain2)
              ORDER BY depth DESC LIMIT 1
            ),
            m.qty
          )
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
