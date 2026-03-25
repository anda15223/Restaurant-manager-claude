
-- 1. Locations table
CREATE TABLE public.locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  type text NOT NULL DEFAULT 'restaurant',
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.locations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users can read locations" ON public.locations FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins can manage locations" ON public.locations FOR ALL TO authenticated USING (has_role(auth.uid(), 'admin'::app_role)) WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

-- 2. Invoice product mapping table
CREATE TABLE public.invoice_product_mapping (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_product_name text NOT NULL UNIQUE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.invoice_product_mapping ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users can read mappings" ON public.invoice_product_mapping FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins and managers can insert mappings" ON public.invoice_product_mapping FOR INSERT TO authenticated WITH CHECK (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role));
CREATE POLICY "Admins can update mappings" ON public.invoice_product_mapping FOR UPDATE TO authenticated USING (has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Admins can delete mappings" ON public.invoice_product_mapping FOR DELETE TO authenticated USING (has_role(auth.uid(), 'admin'::app_role));

-- 3. Inventory snapshots (employee stock counts)
CREATE TABLE public.inventory_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id uuid NOT NULL REFERENCES public.locations(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  quantity numeric NOT NULL,
  counted_by uuid REFERENCES auth.users(id),
  date date NOT NULL DEFAULT CURRENT_DATE,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.inventory_snapshots ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins and managers can read snapshots" ON public.inventory_snapshots FOR SELECT TO authenticated USING (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role));
CREATE POLICY "Authenticated users can insert snapshots" ON public.inventory_snapshots FOR INSERT TO authenticated WITH CHECK (true);

-- 4. Delivery requests
CREATE TABLE public.delivery_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id uuid NOT NULL REFERENCES public.locations(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  quantity_requested numeric NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  requested_by uuid REFERENCES auth.users(id),
  date date NOT NULL DEFAULT CURRENT_DATE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.delivery_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users can read delivery requests" ON public.delivery_requests FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated users can insert delivery requests" ON public.delivery_requests FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Admins and managers can update delivery requests" ON public.delivery_requests FOR UPDATE TO authenticated USING (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role));

-- 5. Delivery execution
CREATE TABLE public.delivery_execution (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.delivery_requests(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  quantity_delivered numeric NOT NULL,
  delivered_by uuid REFERENCES auth.users(id),
  date date NOT NULL DEFAULT CURRENT_DATE,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.delivery_execution ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins and managers can read executions" ON public.delivery_execution FOR SELECT TO authenticated USING (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role));
CREATE POLICY "Admins and managers can insert executions" ON public.delivery_execution FOR INSERT TO authenticated WITH CHECK (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role));

-- Seed locations
INSERT INTO public.locations (name, type) VALUES
  ('Storage', 'warehouse'),
  ('Reffen', 'restaurant'),
  ('Helsingør', 'restaurant'),
  ('Zoo', 'restaurant'),
  ('Bistro', 'restaurant'),
  ('Gaia Aarhus', 'restaurant');
