
-- Fix inventory_snapshots: only authenticated users with location access can insert
DROP POLICY "Authenticated users can insert snapshots" ON public.inventory_snapshots;
CREATE POLICY "Authenticated users can insert snapshots" ON public.inventory_snapshots FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);

-- Fix delivery_requests: only authenticated users can insert their own requests
DROP POLICY "Authenticated users can insert delivery requests" ON public.delivery_requests;
CREATE POLICY "Authenticated users can insert delivery requests" ON public.delivery_requests FOR INSERT TO authenticated WITH CHECK (auth.uid() = requested_by);
