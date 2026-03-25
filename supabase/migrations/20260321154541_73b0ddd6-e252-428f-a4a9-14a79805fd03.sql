
-- Learning table: stores confirmed price/unit/qty per product per supplier
CREATE TABLE public.supplier_price_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  supplier_product_code text,
  unit text,
  quantity numeric,
  unit_price numeric NOT NULL,
  total_price numeric,
  invoice_date date NOT NULL,
  purchase_id uuid REFERENCES public.purchases(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Index for fast lookups by supplier+product
CREATE INDEX idx_sph_supplier_product ON public.supplier_price_history(supplier_id, product_id);
CREATE INDEX idx_sph_product ON public.supplier_price_history(product_id);

-- RLS
ALTER TABLE public.supplier_price_history ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can read price history"
  ON public.supplier_price_history FOR SELECT
  TO authenticated USING (true);

CREATE POLICY "Admins and managers can insert price history"
  ON public.supplier_price_history FOR INSERT
  TO authenticated
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role));

CREATE POLICY "Admins can delete price history"
  ON public.supplier_price_history FOR DELETE
  TO authenticated USING (has_role(auth.uid(), 'admin'::app_role));
