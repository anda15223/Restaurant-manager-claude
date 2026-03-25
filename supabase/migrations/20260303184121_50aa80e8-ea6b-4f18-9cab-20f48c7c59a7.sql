
-- Create recurring_purchases table for automated repeat orders
CREATE TABLE public.recurring_purchases (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  supplier_id UUID NOT NULL REFERENCES public.suppliers(id) ON DELETE CASCADE,
  location TEXT NOT NULL,
  category TEXT NOT NULL,
  total_amount NUMERIC NOT NULL,
  vat_amount NUMERIC,
  notes TEXT,
  frequency TEXT NOT NULL DEFAULT 'weekly', -- weekly, biweekly, monthly
  day_of_week INTEGER, -- 0=Sunday, 1=Monday, etc. (for weekly/biweekly)
  day_of_month INTEGER, -- 1-28 (for monthly)
  is_active BOOLEAN NOT NULL DEFAULT true,
  last_created_at DATE,
  next_due_date DATE,
  created_by UUID,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

ALTER TABLE public.recurring_purchases ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins and managers can select recurring purchases"
  ON public.recurring_purchases FOR SELECT
  USING (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role));

CREATE POLICY "Admins and managers can insert recurring purchases"
  ON public.recurring_purchases FOR INSERT
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role));

CREATE POLICY "Admins and managers can update recurring purchases"
  ON public.recurring_purchases FOR UPDATE
  USING (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role));

CREATE POLICY "Admins can delete recurring purchases"
  ON public.recurring_purchases FOR DELETE
  USING (has_role(auth.uid(), 'admin'::app_role));

CREATE TRIGGER update_recurring_purchases_updated_at
  BEFORE UPDATE ON public.recurring_purchases
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();
