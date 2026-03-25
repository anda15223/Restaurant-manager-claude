
-- Table to store per-user dashboard card visibility settings
CREATE TABLE public.dashboard_card_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  show_sales_overview boolean NOT NULL DEFAULT true,
  show_sales_chart boolean NOT NULL DEFAULT true,
  show_cogs boolean NOT NULL DEFAULT true,
  show_break_even boolean NOT NULL DEFAULT true,
  show_labor_analytics boolean NOT NULL DEFAULT true,
  show_schedule boolean NOT NULL DEFAULT true,
  show_quick_stats boolean NOT NULL DEFAULT true,
  show_profit_loss boolean NOT NULL DEFAULT false,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  UNIQUE (user_id)
);

-- Enable RLS
ALTER TABLE public.dashboard_card_settings ENABLE ROW LEVEL SECURITY;

-- Users can read their own settings
CREATE POLICY "Users can view own card settings"
ON public.dashboard_card_settings
FOR SELECT
TO authenticated
USING (auth.uid() = user_id);

-- Super admins can manage all settings
CREATE POLICY "Super admins can manage all card settings"
ON public.dashboard_card_settings
FOR ALL
TO authenticated
USING (has_role(auth.uid(), 'super_admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'super_admin'::app_role));

-- Trigger for updated_at
CREATE TRIGGER update_dashboard_card_settings_updated_at
BEFORE UPDATE ON public.dashboard_card_settings
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();
