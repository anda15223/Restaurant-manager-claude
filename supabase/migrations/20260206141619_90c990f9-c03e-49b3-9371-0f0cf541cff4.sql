-- Drop existing admin policy on user_locations
DROP POLICY IF EXISTS "Admins can manage all locations" ON public.user_locations;

-- Create separate policies for each operation with proper checks
CREATE POLICY "Admins can view all locations"
  ON public.user_locations
  FOR SELECT
  USING (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can insert locations"
  ON public.user_locations
  FOR INSERT
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can update locations"
  ON public.user_locations
  FOR UPDATE
  USING (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can delete locations"
  ON public.user_locations
  FOR DELETE
  USING (public.has_role(auth.uid(), 'admin'));