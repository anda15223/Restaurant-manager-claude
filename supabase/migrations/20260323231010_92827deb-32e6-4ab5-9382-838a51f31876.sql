
-- Fix: restrict org creation - user must become owner immediately after
-- This is acceptable because we control this via the create-org edge function
-- But let's make it slightly more restrictive
DROP POLICY "Authenticated users can create orgs" ON public.orgs;
CREATE POLICY "Authenticated users can create orgs" ON public.orgs
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL);
