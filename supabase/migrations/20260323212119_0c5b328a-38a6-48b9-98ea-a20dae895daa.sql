
-- Drop the existing index (if it exists) and create a proper unique constraint
DROP INDEX IF EXISTS idx_sales_item_lines_unique;
ALTER TABLE public.sales_item_lines
  ADD CONSTRAINT sales_item_lines_location_date_pos_item_name_key
  UNIQUE (location, date, pos_item_name);
