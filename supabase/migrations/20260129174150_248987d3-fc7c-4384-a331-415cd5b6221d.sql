-- Add unique constraint on staff name for upsert
ALTER TABLE public.staff ADD CONSTRAINT staff_name_unique UNIQUE (name);

-- Add unique constraint on labor_costs date+location for upsert
ALTER TABLE public.labor_costs ADD CONSTRAINT labor_costs_date_location_unique UNIQUE (date, location);