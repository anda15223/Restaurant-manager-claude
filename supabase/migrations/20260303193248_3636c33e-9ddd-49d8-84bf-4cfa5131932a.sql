
-- Add extraction metadata columns to purchases
ALTER TABLE public.purchases 
ADD COLUMN IF NOT EXISTS extraction_json jsonb,
ADD COLUMN IF NOT EXISTS extraction_model text,
ADD COLUMN IF NOT EXISTS extraction_version text;

-- Add deduplication: unique on (supplier_id, invoice_number) when invoice_number is not null
CREATE UNIQUE INDEX IF NOT EXISTS idx_purchases_dedup_invoice_number 
ON public.purchases (supplier_id, invoice_number) 
WHERE invoice_number IS NOT NULL;

-- Fallback dedup: unique on (supplier_id, invoice_date, total_amount) when invoice_number is null
CREATE UNIQUE INDEX IF NOT EXISTS idx_purchases_dedup_fallback 
ON public.purchases (supplier_id, invoice_date, total_amount) 
WHERE invoice_number IS NULL;
