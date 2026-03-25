
-- Fix: restrict INSERT to authenticated admins
DROP POLICY "Service role can insert audit logs" ON public.admin_audit_log;

CREATE POLICY "Admins can insert audit logs"
  ON public.admin_audit_log
  FOR INSERT
  WITH CHECK (has_role(auth.uid(), 'admin'));
