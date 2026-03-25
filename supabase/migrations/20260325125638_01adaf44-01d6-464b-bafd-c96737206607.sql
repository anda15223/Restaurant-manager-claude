ALTER TABLE public.supplier_price_history 
  ADD COLUMN IF NOT EXISTS normalized_unit_cost numeric,
  ADD COLUMN IF NOT EXISTS normalized_qty numeric,
  ADD COLUMN IF NOT EXISTS normalized_unit text;