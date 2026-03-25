ALTER TABLE public.purchase_line_items 
ADD COLUMN IF NOT EXISTS discount numeric DEFAULT 0;