-- Automatically delete login_history records older than 24 hours
CREATE OR REPLACE FUNCTION public.cleanup_old_login_history()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  DELETE FROM public.login_history
  WHERE logged_in_at < now() - interval '24 hours';
$$;

-- Create a cron job to run cleanup every hour
SELECT cron.schedule(
  'cleanup-login-history',
  '0 * * * *',
  'SELECT public.cleanup_old_login_history()'
);