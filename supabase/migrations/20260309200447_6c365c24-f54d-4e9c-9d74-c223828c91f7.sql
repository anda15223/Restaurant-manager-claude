
-- Invoice unit dictionary for OCR normalization
CREATE TABLE public.invoice_units (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  raw_unit TEXT NOT NULL,
  normalized_unit TEXT NOT NULL,
  unit_category TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'da',
  supplier_id UUID REFERENCES public.suppliers(id) ON DELETE SET NULL,
  notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(raw_unit, supplier_id)
);

ALTER TABLE public.invoice_units ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can read invoice_units"
  ON public.invoice_units FOR SELECT TO authenticated
  USING (true);

CREATE POLICY "Admins and managers can insert invoice_units"
  ON public.invoice_units FOR INSERT TO authenticated
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role));

CREATE POLICY "Admins can update invoice_units"
  ON public.invoice_units FOR UPDATE TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins can delete invoice_units"
  ON public.invoice_units FOR DELETE TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role));

-- Product pack conversions table
CREATE TABLE public.product_pack_conversions (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  normalized_unit TEXT NOT NULL,
  quantity_per_pack NUMERIC NOT NULL,
  base_unit TEXT NOT NULL,
  supplier_id UUID REFERENCES public.suppliers(id) ON DELETE SET NULL,
  notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(product_id, normalized_unit, supplier_id)
);

ALTER TABLE public.product_pack_conversions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can read product_pack_conversions"
  ON public.product_pack_conversions FOR SELECT TO authenticated
  USING (true);

CREATE POLICY "Admins and managers can insert product_pack_conversions"
  ON public.product_pack_conversions FOR INSERT TO authenticated
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role));

CREATE POLICY "Admins can update product_pack_conversions"
  ON public.product_pack_conversions FOR UPDATE TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins can delete product_pack_conversions"
  ON public.product_pack_conversions FOR DELETE TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role));

-- Seed Danish unit dictionary
INSERT INTO public.invoice_units (raw_unit, normalized_unit, unit_category, notes) VALUES
  ('KG', 'kg', 'weight', 'kilogram'),
  ('G', 'g', 'weight', 'gram'),
  ('L', 'liter', 'volume', 'liter'),
  ('ML', 'ml', 'volume', 'milliliter'),
  ('STK', 'piece', 'count', 'standard Danish abbreviation for piece/item'),
  ('BG', 'bag', 'package', 'usually bag; often frozen goods, vegetables, dry products'),
  ('KRT', 'carton', 'carton', 'karton / carton'),
  ('KASSE', 'case', 'case', 'shipping case / case pack'),
  ('BAKKE', 'tray', 'tray', 'tray / flat package'),
  ('DÅSE', 'can', 'can', 'can / tin; very important for oil, canned products, sauces'),
  ('DASE', 'can', 'can', 'OCR fallback for DÅSE when Å is lost'),
  ('PAKKE', 'pack', 'pack', 'package / pack'),
  ('PK', 'pack', 'pack', 'short OCR-compatible form'),
  ('BO', 'bottle', 'bottle', 'confirmed by user as bottle'),
  ('FL', 'bottle', 'bottle', 'bottle, if present in other invoices'),
  ('GL', 'jar', 'jar', 'glass jar / preserved goods container'),
  ('SP', 'bucket', 'bucket', 'if used by supplier; verify with invoice history'),
  ('BDT', 'bunch', 'bunch', 'common for herbs such as coriander, parsley'),
  ('SA', 'sack', 'sack', 'usually sack or large bag, often flour or dry goods'),
  ('POS', 'portion', 'count', 'portion unit if found on packaging items'),
  ('RL', 'roll', 'roll', 'for paper, foil, cleaning products'),
  ('ARK', 'sheet', 'sheet', 'for paper products'),
  ('BØTTE', 'tub', 'tub', 'Danish tub/container'),
  ('BOTTE', 'tub', 'tub', 'OCR fallback for BØTTE');
