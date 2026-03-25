
-- Units table
CREATE TABLE public.units (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  description text,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.units (code, description) VALUES
  ('kg', 'Kilograms'), ('pcs', 'Pieces'), ('box', 'Boxes'), ('l', 'Liters'),
  ('pack', 'Packs'), ('stk', 'Stykker / Pieces'), ('g', 'Grams'),
  ('ml', 'Milliliters'), ('bag', 'Bags'), ('pallet', 'Pallets');

-- Products table
CREATE TABLE public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  default_unit_id uuid REFERENCES public.units(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Inventory movement type enum
CREATE TYPE public.movement_type AS ENUM (
  'purchase', 'import', 'transfer_in', 'transfer_out', 'adjustment'
);

-- Inventory movements (append-only ledger)
CREATE TABLE public.inventory_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id uuid NOT NULL REFERENCES public.cost_centers(id),
  product_id uuid NOT NULL REFERENCES public.products(id),
  qty numeric NOT NULL,
  unit_id uuid NOT NULL REFERENCES public.units(id),
  unit_cost numeric,
  movement_type movement_type NOT NULL,
  reference_type text,
  reference_id uuid,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Inventory balances (fast current stock)
CREATE TABLE public.inventory_balances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id uuid NOT NULL REFERENCES public.cost_centers(id),
  product_id uuid NOT NULL REFERENCES public.products(id),
  qty_on_hand numeric NOT NULL DEFAULT 0,
  avg_unit_cost numeric,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(location_id, product_id)
);

-- RLS
ALTER TABLE public.units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_balances ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can read units" ON public.units FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins and managers can insert units" ON public.units FOR INSERT TO authenticated WITH CHECK (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role));
CREATE POLICY "Admins can update units" ON public.units FOR UPDATE TO authenticated USING (has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Admins can delete units" ON public.units FOR DELETE TO authenticated USING (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Authenticated users can read products" ON public.products FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins and managers can insert products" ON public.products FOR INSERT TO authenticated WITH CHECK (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role));
CREATE POLICY "Admins and managers can update products" ON public.products FOR UPDATE TO authenticated USING (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role));
CREATE POLICY "Admins can delete products" ON public.products FOR DELETE TO authenticated USING (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Users can read movements" ON public.inventory_movements FOR SELECT TO authenticated USING (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role));
CREATE POLICY "Admins and managers can insert movements" ON public.inventory_movements FOR INSERT TO authenticated WITH CHECK (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role));

CREATE POLICY "Users can read balances" ON public.inventory_balances FOR SELECT TO authenticated USING (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role));
CREATE POLICY "System can upsert balances" ON public.inventory_balances FOR INSERT TO authenticated WITH CHECK (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role));
CREATE POLICY "System can update balances" ON public.inventory_balances FOR UPDATE TO authenticated USING (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role));

-- Trigger to auto-update balances on movement insert
CREATE OR REPLACE FUNCTION public.update_inventory_balance()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  INSERT INTO public.inventory_balances (location_id, product_id, qty_on_hand, avg_unit_cost, updated_at)
  VALUES (NEW.location_id, NEW.product_id, NEW.qty, NEW.unit_cost, now())
  ON CONFLICT (location_id, product_id) DO UPDATE SET
    qty_on_hand = inventory_balances.qty_on_hand + NEW.qty,
    avg_unit_cost = CASE
      WHEN NEW.qty > 0 AND NEW.unit_cost IS NOT NULL THEN
        CASE WHEN inventory_balances.qty_on_hand + NEW.qty > 0 THEN
          (COALESCE(inventory_balances.avg_unit_cost, 0) * inventory_balances.qty_on_hand + NEW.unit_cost * NEW.qty) / (inventory_balances.qty_on_hand + NEW.qty)
        ELSE inventory_balances.avg_unit_cost END
      ELSE inventory_balances.avg_unit_cost END,
    updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_update_inventory_balance
  AFTER INSERT ON public.inventory_movements
  FOR EACH ROW
  EXECUTE FUNCTION public.update_inventory_balance();
