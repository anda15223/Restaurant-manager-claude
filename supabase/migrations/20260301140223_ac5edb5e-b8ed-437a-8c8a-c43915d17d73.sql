
-- RPC to aggregate sales data server-side
-- Takes pre-computed date ranges from the client and returns aggregated totals
CREATE OR REPLACE FUNCTION public.get_sales_summary(
  _locations text[],
  _selected_date date,
  _week_start date,
  _week_end date,
  _month_start date,
  _month_end date,
  _year_start date,
  _ly_same_day date,
  _ly_week_start date,
  _ly_week_end date,
  _ly_month_start date,
  _ly_month_end date,
  _ly_year_start date,
  _ly_year_end date,
  _2024_same_day date,
  _2024_week_start date,
  _2024_week_end date,
  _2024_month_start date,
  _2024_month_end date
)
RETURNS json
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = 'public'
AS $$
  SELECT json_build_object(
    'today', COALESCE(SUM(amount) FILTER (WHERE date = _selected_date), 0),
    'week', COALESCE(SUM(amount) FILTER (WHERE date >= _week_start AND date <= _week_end), 0),
    'month', COALESCE(SUM(amount) FILTER (WHERE date >= _month_start AND date <= _month_end), 0),
    'year', COALESCE(SUM(amount) FILTER (WHERE date >= _year_start AND date <= _selected_date), 0),
    'lastYearSameDay', COALESCE(SUM(amount) FILTER (WHERE date = _ly_same_day), 0),
    'lastYearSameWeek', COALESCE(SUM(amount) FILTER (WHERE date >= _ly_week_start AND date <= _ly_week_end), 0),
    'lastYearSameMonth', COALESCE(SUM(amount) FILTER (WHERE date >= _ly_month_start AND date <= _ly_month_end), 0),
    'lastYearTotal', COALESCE(SUM(amount) FILTER (WHERE date >= _ly_year_start AND date <= _ly_year_end), 0),
    'year2024SameDay', COALESCE(SUM(amount) FILTER (WHERE date = _2024_same_day), 0),
    'year2024SameWeek', COALESCE(SUM(amount) FILTER (WHERE date >= _2024_week_start AND date <= _2024_week_end), 0),
    'year2024SameMonth', COALESCE(SUM(amount) FILTER (WHERE date >= _2024_month_start AND date <= _2024_month_end), 0),
    'year2024Total', COALESCE(SUM(amount) FILTER (WHERE date >= '2024-01-01' AND date <= '2024-12-31'), 0),
    'ordersToday', COALESCE(SUM(order_count) FILTER (WHERE date = _selected_date), 0),
    'ordersWeek', COALESCE(SUM(order_count) FILTER (WHERE date >= _week_start AND date <= _week_end), 0),
    'ordersMonth', COALESCE(SUM(order_count) FILTER (WHERE date >= _month_start AND date <= _month_end), 0),
    'ordersYear', COALESCE(SUM(order_count) FILTER (WHERE date >= _year_start AND date <= _selected_date), 0)
  )
  FROM sales
  WHERE location = ANY(_locations)
    AND (
      has_role(auth.uid(), 'admin'::app_role)
      OR user_has_location_access(auth.uid(), location)
    );
$$;

-- RPC to get sales breakdown by location
CREATE OR REPLACE FUNCTION public.get_sales_breakdown(
  _locations text[],
  _selected_date date,
  _week_start date,
  _week_end date,
  _month_start date,
  _month_end date,
  _year_start date
)
RETURNS json
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = 'public'
AS $$
  SELECT COALESCE(json_object_agg(loc_data.location, loc_data.totals), '{}'::json)
  FROM (
    SELECT 
      location,
      json_build_object(
        'today', COALESCE(SUM(amount) FILTER (WHERE date = _selected_date), 0),
        'week', COALESCE(SUM(amount) FILTER (WHERE date >= _week_start AND date <= _week_end), 0),
        'month', COALESCE(SUM(amount) FILTER (WHERE date >= _month_start AND date <= _month_end), 0),
        'year', COALESCE(SUM(amount) FILTER (WHERE date >= _year_start AND date <= _selected_date), 0)
      ) AS totals
    FROM sales
    WHERE location = ANY(_locations)
      AND date >= _year_start
      AND date <= _selected_date
      AND (
        has_role(auth.uid(), 'admin'::app_role)
        OR user_has_location_access(auth.uid(), location)
      )
    GROUP BY location
  ) loc_data;
$$;
