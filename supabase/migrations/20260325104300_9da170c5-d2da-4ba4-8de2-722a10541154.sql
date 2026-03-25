-- Add weight/yield/normalized fields to purchase_line_items
ALTER TABLE public.purchase_line_items
  ADD COLUMN gross_weight numeric DEFAULT NULL,
  ADD COLUMN net_weight numeric DEFAULT NULL,
  ADD COLUMN yield_ratio numeric DEFAULT NULL,
  ADD COLUMN normalized_qty numeric DEFAULT NULL,
  ADD COLUMN normalized_unit text DEFAULT NULL,
  ADD COLUMN normalized_unit_cost numeric DEFAULT NULL,
  ADD COLUMN conversion_source text DEFAULT NULL;

-- Add default yield to products
ALTER TABLE public.products
  ADD COLUMN default_yield numeric DEFAULT NULL,
  ADD COLUMN yield_type text DEFAULT NULL;

-- Add date-effective fields + source to pack conversions
ALTER TABLE public.product_pack_conversions
  ADD COLUMN effective_from date DEFAULT NULL,
  ADD COLUMN effective_to date DEFAULT NULL,
  ADD COLUMN conversion_source text DEFAULT 'manual';