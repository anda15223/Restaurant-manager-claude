
CREATE OR REPLACE FUNCTION public.get_profit_data(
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
SET search_path TO 'public'
AS $$
  SELECT json_build_object(
    'sales_by_location', (
      SELECT COALESCE(json_object_agg(loc_data.location, loc_data.totals), '{}'::json)
      FROM (
        SELECT
          location,
          json_build_object(
            'day', COALESCE(SUM(amount) FILTER (WHERE date = _selected_date), 0),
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
      ) loc_data
    ),
    'labor_by_period', (
      SELECT json_build_object(
        'day', COALESCE(SUM(total_cost) FILTER (WHERE date = _selected_date), 0),
        'week', COALESCE(SUM(total_cost) FILTER (WHERE date >= _week_start AND date <= _week_end), 0),
        'month', COALESCE(SUM(total_cost) FILTER (WHERE date >= _month_start AND date <= _month_end), 0),
        'year', COALESCE(SUM(total_cost) FILTER (WHERE date >= _year_start AND date <= _selected_date), 0)
      )
      FROM labor_costs
      WHERE location = ANY(_locations)
        AND date >= _year_start
        AND date <= _selected_date
        AND (
          has_role(auth.uid(), 'admin'::app_role)
          OR user_has_location_access(auth.uid(), location)
        )
    )
  );
$$;
