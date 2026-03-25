-- Create supplier packaging rules table
CREATE TABLE public.supplier_packaging_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  raw_description_pattern text NOT NULL,
  purchase_unit text NOT NULL,
  contains_qty numeric NOT NULL,
  base_unit text NOT NULL,
  multiplier numeric NULL,
  source text NOT NULL DEFAULT 'manual',
  confidence numeric NOT NULL DEFAULT 1.0,
  effective_from date NULL,
  effective_to date NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_supplier_packaging_rules_supplier_product
  ON public.supplier_packaging_rules (supplier_id, product_id);

CREATE INDEX idx_supplier_packaging_rules_active
  ON public.supplier_packaging_rules (is_active);

-- RLS
ALTER TABLE public.supplier_packaging_rules ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can read packaging rules"
  ON public.supplier_packaging_rules FOR SELECT TO authenticated
  USING (true);

CREATE POLICY "Admins and managers can insert packaging rules"
  ON public.supplier_packaging_rules FOR INSERT TO authenticated
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role));

CREATE POLICY "Admins and managers can update packaging rules"
  ON public.supplier_packaging_rules FOR UPDATE TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role));

CREATE POLICY "Admins can delete packaging rules"
  ON public.supplier_packaging_rules FOR DELETE TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role));

-- Add columns to purchase_line_items (only ones that don't exist yet)
ALTER TABLE public.purchase_line_items
  ADD COLUMN IF NOT EXISTS purchase_unit text,
  ADD COLUMN IF NOT EXISTS packaging_rule_id uuid REFERENCES public.supplier_packaging_rules(id),
  ADD COLUMN IF NOT EXISTS resolution_status text DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS resolution_notes text;