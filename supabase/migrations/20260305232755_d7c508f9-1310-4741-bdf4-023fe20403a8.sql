
-- Drop the restrictive SELECT policies on user_locations
DROP POLICY IF EXISTS "Admins can view all locations" ON public.user_locations;
DROP POLICY IF EXISTS "Users can view own locations" ON public.user_locations;

-- Recreate them as PERMISSIVE (default) so either condition grants access
CREATE POLICY "Admins can view all locations"
  ON public.user_locations
  FOR SELECT
  TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Users can view own locations"
  ON public.user_locations
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);
