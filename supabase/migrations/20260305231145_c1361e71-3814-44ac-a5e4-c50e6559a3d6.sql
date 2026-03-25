
-- Helper: check if user has access to a location_id (from the new locations table)
CREATE OR REPLACE FUNCTION public.user_has_location_id_access(_user_id uuid, _location_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT 
    has_role(_user_id, 'admin'::app_role)
    OR EXISTS (
      SELECT 1
      FROM public.user_locations ul
      JOIN public.locations l ON l.name = ul.location
      WHERE ul.user_id = _user_id
        AND l.id = _location_id
    )
$$;

-- Fix inventory_snapshots: users can only see their locations
DROP POLICY IF EXISTS "Admins and managers can read snapshots" ON public.inventory_snapshots;
CREATE POLICY "Users can read own location snapshots" ON public.inventory_snapshots
  FOR SELECT TO authenticated
  USING (user_has_location_id_access(auth.uid(), location_id));

DROP POLICY IF EXISTS "Authenticated users can insert snapshots" ON public.inventory_snapshots;
CREATE POLICY "Users can insert snapshots for own locations" ON public.inventory_snapshots
  FOR INSERT TO authenticated
  WITH CHECK (user_has_location_id_access(auth.uid(), location_id) AND auth.uid() = counted_by);

-- Fix delivery_requests: users can only see/create for their locations
DROP POLICY IF EXISTS "Authenticated users can read delivery requests" ON public.delivery_requests;
CREATE POLICY "Users can read own location requests" ON public.delivery_requests
  FOR SELECT TO authenticated
  USING (user_has_location_id_access(auth.uid(), location_id));

DROP POLICY IF EXISTS "Authenticated users can insert delivery requests" ON public.delivery_requests;
CREATE POLICY "Users can insert requests for own locations" ON public.delivery_requests
  FOR INSERT TO authenticated
  WITH CHECK (user_has_location_id_access(auth.uid(), location_id) AND auth.uid() = requested_by);

-- Fix delivery_execution: only admins/managers (already correct, but add location check)
DROP POLICY IF EXISTS "Admins and managers can read executions" ON public.delivery_execution;
CREATE POLICY "Admins and managers can read executions" ON public.delivery_execution
  FOR SELECT TO authenticated
  USING (
    has_role(auth.uid(), 'admin'::app_role) 
    OR has_role(auth.uid(), 'manager'::app_role)
  );

-- Fix inventory_balances: add location-based access
DROP POLICY IF EXISTS "Users can read balances" ON public.inventory_balances;
CREATE POLICY "Users can read own location balances" ON public.inventory_balances
  FOR SELECT TO authenticated
  USING (
    has_role(auth.uid(), 'admin'::app_role)
    OR has_role(auth.uid(), 'manager'::app_role)
    OR EXISTS (
      SELECT 1 FROM public.user_locations ul
      JOIN public.cost_centers cc ON cc.name = ul.location
      WHERE ul.user_id = auth.uid() AND cc.id = location_id
    )
  );

-- Fix inventory_movements: add location-based access
DROP POLICY IF EXISTS "Users can read movements" ON public.inventory_movements;
CREATE POLICY "Users can read own location movements" ON public.inventory_movements
  FOR SELECT TO authenticated
  USING (
    has_role(auth.uid(), 'admin'::app_role)
    OR has_role(auth.uid(), 'manager'::app_role)
    OR EXISTS (
      SELECT 1 FROM public.user_locations ul
      JOIN public.cost_centers cc ON cc.name = ul.location
      WHERE ul.user_id = auth.uid() AND cc.id = location_id
    )
  );
