
-- 1. Extend suppliers table
ALTER TABLE public.suppliers
  ADD COLUMN IF NOT EXISTS cvr text,
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS phone text,
  ADD COLUMN IF NOT EXISTS payment_terms text,
  ADD COLUMN IF NOT EXISTS default_category text;

-- Allow admins/managers to manage suppliers
CREATE POLICY "Admins can insert suppliers"
  ON public.suppliers FOR INSERT
  WITH CHECK (has_role(auth.uid(), 'manager'::app_role) OR has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins can update suppliers"
  ON public.suppliers FOR UPDATE
  USING (has_role(auth.uid(), 'manager'::app_role) OR has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins can delete suppliers"
  ON public.suppliers FOR DELETE
  USING (has_role(auth.uid(), 'admin'::app_role));

-- 2. Create purchases table
CREATE TABLE public.purchases (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id),
  location text NOT NULL,
  invoice_date date NOT NULL,
  invoice_number text,
  payment_date date,
  total_amount numeric NOT NULL,
  vat_amount numeric,
  category text NOT NULL,
  status text NOT NULL DEFAULT 'received',
  notes text,
  attachment_url text,
  created_by uuid,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

ALTER TABLE public.purchases ENABLE ROW LEVEL SECURITY;

-- RLS: admins/managers can do everything
CREATE POLICY "Admins and managers can select purchases"
  ON public.purchases FOR SELECT
  USING (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role) OR user_has_location_access(auth.uid(), location));

CREATE POLICY "Admins and managers can insert purchases"
  ON public.purchases FOR INSERT
  WITH CHECK (has_role(auth.uid(), 'manager'::app_role) OR has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins and managers can update purchases"
  ON public.purchases FOR UPDATE
  USING (has_role(auth.uid(), 'manager'::app_role) OR has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins can delete purchases"
  ON public.purchases FOR DELETE
  USING (has_role(auth.uid(), 'admin'::app_role));

-- Trigger for updated_at
CREATE TRIGGER update_purchases_updated_at
  BEFORE UPDATE ON public.purchases
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- 3. Create storage bucket for invoice attachments
INSERT INTO storage.buckets (id, name, public) VALUES ('invoice-attachments', 'invoice-attachments', false);

CREATE POLICY "Authenticated users can upload invoices"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'invoice-attachments' AND auth.uid() IS NOT NULL);

CREATE POLICY "Authenticated users can view invoices"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'invoice-attachments' AND auth.uid() IS NOT NULL);

CREATE POLICY "Admins can delete invoice attachments"
  ON storage.objects FOR DELETE
  USING (bucket_id = 'invoice-attachments' AND has_role(auth.uid(), 'admin'::app_role));
