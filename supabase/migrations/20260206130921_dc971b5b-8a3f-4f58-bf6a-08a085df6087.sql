-- Create user_locations table to map users to their allowed locations
CREATE TABLE public.user_locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  location text NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  UNIQUE (user_id, location)
);

-- Enable RLS
ALTER TABLE public.user_locations ENABLE ROW LEVEL SECURITY;

-- Users can view their own location assignments
CREATE POLICY "Users can view own locations"
  ON public.user_locations
  FOR SELECT
  USING (auth.uid() = user_id);

-- Admins can manage all location assignments
CREATE POLICY "Admins can manage all locations"
  ON public.user_locations
  FOR ALL
  USING (public.has_role(auth.uid(), 'admin'));

-- Create a security definer function to check if user has access to a location
CREATE OR REPLACE FUNCTION public.user_has_location_access(_user_id uuid, _location text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_locations
    WHERE user_id = _user_id
      AND location = _location
  )
  OR public.has_role(_user_id, 'admin')
$$;

-- Create function to get user's allowed locations
CREATE OR REPLACE FUNCTION public.get_user_locations(_user_id uuid)
RETURNS SETOF text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT location
  FROM public.user_locations
  WHERE user_id = _user_id
$$;

-- Update RLS policies for sales table to filter by user's locations
DROP POLICY IF EXISTS "Authenticated users can read sales" ON public.sales;
CREATE POLICY "Users can read sales for their locations"
  ON public.sales
  FOR SELECT
  USING (
    public.has_role(auth.uid(), 'admin') 
    OR public.user_has_location_access(auth.uid(), location)
  );

-- Update RLS policies for labor_costs table
DROP POLICY IF EXISTS "Authenticated users can read labor_costs" ON public.labor_costs;
CREATE POLICY "Users can read labor_costs for their locations"
  ON public.labor_costs
  FOR SELECT
  USING (
    public.has_role(auth.uid(), 'admin') 
    OR public.user_has_location_access(auth.uid(), location)
  );

-- Update RLS policies for schedules table
DROP POLICY IF EXISTS "Authenticated users can read schedules" ON public.schedules;
CREATE POLICY "Users can read schedules for their locations"
  ON public.schedules
  FOR SELECT
  USING (
    public.has_role(auth.uid(), 'admin') 
    OR public.user_has_location_access(auth.uid(), location)
  );

-- Update RLS policies for staff table
DROP POLICY IF EXISTS "Authenticated users can read staff" ON public.staff;
CREATE POLICY "Users can read staff for their locations"
  ON public.staff
  FOR SELECT
  USING (
    public.has_role(auth.uid(), 'admin') 
    OR public.user_has_location_access(auth.uid(), location)
  );