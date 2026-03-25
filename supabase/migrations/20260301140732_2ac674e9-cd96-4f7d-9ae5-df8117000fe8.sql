
-- RPC to aggregate monthly sales by year, grouped by month
-- Returns 12 rows, one per month, with totals for each year
CREATE OR REPLACE FUNCTION public.get_monthly_sales_comparison(
  _locations text[]
)
RETURNS json
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = 'public'
AS $$
  SELECT COALESCE(json_agg(row_data ORDER BY month_num), '[]'::json)
  FROM (
    SELECT
      EXTRACT(MONTH FROM date)::int AS month_num,
      COALESCE(SUM(amount) FILTER (WHERE EXTRACT(YEAR FROM date) = 2023), 0) AS sales_2023,
      COALESCE(SUM(amount) FILTER (WHERE EXTRACT(YEAR FROM date) = 2024), 0) AS sales_2024,
      COALESCE(SUM(amount) FILTER (WHERE EXTRACT(YEAR FROM date) = 2025), 0) AS sales_2025,
      COALESCE(SUM(amount) FILTER (WHERE EXTRACT(YEAR FROM date) = 2026), 0) AS sales_2026
    FROM sales
    WHERE location = ANY(_locations)
      AND date >= '2023-01-01'
      AND date <= '2026-12-31'
      AND (
        has_role(auth.uid(), 'admin'::app_role)
        OR user_has_location_access(auth.uid(), location)
      )
    GROUP BY EXTRACT(MONTH FROM date)
  ) row_data;
$$;
