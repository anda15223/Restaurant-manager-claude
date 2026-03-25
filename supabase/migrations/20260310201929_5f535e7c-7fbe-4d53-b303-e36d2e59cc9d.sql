
-- Supplier product code mapping table
CREATE TABLE public.supplier_product_map (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id) ON DELETE CASCADE,
  supplier_product_code text NOT NULL,
  supplier_product_name text,
  inventory_product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  confidence_score numeric DEFAULT 1.0,
  match_count integer DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(supplier_id, supplier_product_code)
);

-- RLS
ALTER TABLE public.supplier_product_map ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can read supplier product map"
  ON public.supplier_product_map FOR SELECT TO authenticated
  USING (true);

CREATE POLICY "Admins and managers can insert supplier product map"
  ON public.supplier_product_map FOR INSERT TO authenticated
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role));

CREATE POLICY "Admins and managers can update supplier product map"
  ON public.supplier_product_map FOR UPDATE TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role));

CREATE POLICY "Admins can delete supplier product map"
  ON public.supplier_product_map FOR DELETE TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role));

-- Index for fast lookups
CREATE INDEX idx_supplier_product_map_lookup 
  ON public.supplier_product_map(supplier_id, supplier_product_code);
