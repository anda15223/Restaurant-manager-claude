
DROP POLICY IF EXISTS "Admins can view all login history" ON public.login_history;

CREATE POLICY "Super admins can view all login history"
ON public.login_history
FOR SELECT
USING (has_role(auth.uid(), 'super_admin'::app_role));
