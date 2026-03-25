
-- First, remove any existing duplicates by keeping only one record per (date, hour, location)
DELETE FROM public.sales a
USING public.sales b
WHERE a.id > b.id
  AND a.date = b.date
  AND a.hour IS NOT DISTINCT FROM b.hour
  AND a.location = b.location;

-- Add unique constraint to prevent duplicate records
ALTER TABLE public.sales
ADD CONSTRAINT sales_date_hour_location_unique UNIQUE (date, hour, location);
