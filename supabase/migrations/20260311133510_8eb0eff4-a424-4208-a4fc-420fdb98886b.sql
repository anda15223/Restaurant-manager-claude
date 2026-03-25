
-- Junction table: which products are relevant to each location
CREATE TABLE public.location_products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id uuid NOT NULL REFERENCES public.locations(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(location_id, product_id)
);

-- RLS
ALTER TABLE public.location_products ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can read location_products"
  ON public.location_products FOR SELECT TO authenticated
  USING (true);

CREATE POLICY "Admins and managers can insert location_products"
  ON public.location_products FOR INSERT TO authenticated
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role));

CREATE POLICY "Admins can delete location_products"
  ON public.location_products FOR DELETE TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role));
