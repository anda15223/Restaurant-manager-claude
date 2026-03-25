
-- Add supplier quantity tracking to inventory_movements
ALTER TABLE public.inventory_movements
  ADD COLUMN IF NOT EXISTS supplier_qty numeric,
  ADD COLUMN IF NOT EXISTS supplier_unit text;
