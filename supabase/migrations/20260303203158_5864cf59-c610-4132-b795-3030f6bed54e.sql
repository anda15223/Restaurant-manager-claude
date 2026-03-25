
-- Add is_vat flag to purchase_line_items for excluding VAT from cost calculations
ALTER TABLE public.purchase_line_items
ADD COLUMN is_vat boolean NOT NULL DEFAULT false;

-- Mark existing VAT lines
UPDATE public.purchase_line_items
SET is_vat = true
WHERE description ILIKE '%moms%' OR description ILIKE '%vat%';
