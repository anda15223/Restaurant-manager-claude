-- Add order_count column to sales table to track number of orders per hour
ALTER TABLE public.sales 
ADD COLUMN order_count integer DEFAULT 0;