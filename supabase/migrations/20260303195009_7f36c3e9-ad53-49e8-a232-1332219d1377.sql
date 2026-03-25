
-- Create cost_centers table
CREATE TABLE public.cost_centers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  type text NOT NULL DEFAULT 'venue' CHECK (type IN ('venue', 'storage', 'festival')),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.cost_centers ENABLE ROW LEVEL SECURITY;

-- All authenticated users can read cost centers
CREATE POLICY "Authenticated users can read cost centers"
  ON public.cost_centers FOR SELECT
  TO authenticated
  USING (true);

-- Only admins can manage cost centers
CREATE POLICY "Admins can insert cost centers"
  ON public.cost_centers FOR INSERT
  TO authenticated
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins can update cost centers"
  ON public.cost_centers FOR UPDATE
  TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins can delete cost centers"
  ON public.cost_centers FOR DELETE
  TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role));

-- Seed default cost centers
INSERT INTO public.cost_centers (name, type) VALUES
  ('Storage / The Fish Bistro', 'storage'),
  ('Storage / The Fish Project Helsingør', 'storage'),
  ('Storage / The Fish Project Reffen', 'storage'),
  ('Storage / The Fish Project Zoo', 'storage'),
  ('Gaia Aarhus', 'venue'),
  ('Festival', 'festival');

-- Add cost_center_id column to purchase_line_items
ALTER TABLE public.purchase_line_items
  ADD COLUMN cost_center_id uuid REFERENCES public.cost_centers(id);

-- Create sales_daily placeholder table for future POS/Wolt integration
CREATE TABLE public.sales_daily (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cost_center_id uuid REFERENCES public.cost_centers(id),
  date date NOT NULL DEFAULT CURRENT_DATE,
  source text NOT NULL DEFAULT 'pos' CHECK (source IN ('pos', 'wolt', 'manual')),
  gross_sales numeric(12,2) NOT NULL DEFAULT 0,
  net_sales numeric(12,2) NOT NULL DEFAULT 0,
  location text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.sales_daily ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can read sales_daily for their locations"
  ON public.sales_daily FOR SELECT
  TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role) OR user_has_location_access(auth.uid(), location));
