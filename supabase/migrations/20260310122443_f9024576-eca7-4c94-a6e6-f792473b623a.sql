
-- Menu items from POS system
CREATE TABLE public.menu_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pos_code text,
  name text NOT NULL,
  category text,
  sales_price numeric,
  is_active boolean NOT NULL DEFAULT true,
  recipe_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Recipe headers
CREATE TABLE public.recipes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  yield_qty numeric NOT NULL DEFAULT 1,
  yield_unit text NOT NULL DEFAULT 'portion',
  is_active boolean NOT NULL DEFAULT true,
  valid_from date,
  valid_to date,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Recipe ingredient lines (BOM)
CREATE TABLE public.recipe_ingredients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipe_id uuid NOT NULL REFERENCES public.recipes(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id),
  quantity numeric NOT NULL,
  unit text NOT NULL,
  prep_loss_pct numeric DEFAULT 0,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Add FK from menu_items to recipes
ALTER TABLE public.menu_items 
  ADD CONSTRAINT menu_items_recipe_id_fkey 
  FOREIGN KEY (recipe_id) REFERENCES public.recipes(id) ON DELETE SET NULL;

-- Sales line items (individual sold items from POS)
CREATE TABLE public.sales_item_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  location text NOT NULL,
  date date NOT NULL DEFAULT CURRENT_DATE,
  menu_item_id uuid REFERENCES public.menu_items(id),
  pos_item_name text,
  quantity numeric NOT NULL DEFAULT 1,
  unit_price numeric,
  total_price numeric,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Theoretical consumption log (calculated deductions)
CREATE TABLE public.theoretical_consumption (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  location text NOT NULL,
  date date NOT NULL,
  product_id uuid NOT NULL REFERENCES public.products(id),
  recipe_id uuid REFERENCES public.recipes(id),
  menu_item_id uuid REFERENCES public.menu_items(id),
  quantity_used numeric NOT NULL,
  unit text NOT NULL,
  unit_cost numeric,
  total_cost numeric,
  calculation_source text NOT NULL DEFAULT 'recipe',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.menu_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recipes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recipe_ingredients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_item_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.theoretical_consumption ENABLE ROW LEVEL SECURITY;

-- RLS: menu_items
CREATE POLICY "Authenticated users can read menu items" ON public.menu_items FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins and managers can insert menu items" ON public.menu_items FOR INSERT TO authenticated WITH CHECK (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role));
CREATE POLICY "Admins and managers can update menu items" ON public.menu_items FOR UPDATE TO authenticated USING (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role));
CREATE POLICY "Admins can delete menu items" ON public.menu_items FOR DELETE TO authenticated USING (has_role(auth.uid(), 'admin'::app_role));

-- RLS: recipes
CREATE POLICY "Authenticated users can read recipes" ON public.recipes FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins and managers can insert recipes" ON public.recipes FOR INSERT TO authenticated WITH CHECK (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role));
CREATE POLICY "Admins and managers can update recipes" ON public.recipes FOR UPDATE TO authenticated USING (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role));
CREATE POLICY "Admins can delete recipes" ON public.recipes FOR DELETE TO authenticated USING (has_role(auth.uid(), 'admin'::app_role));

-- RLS: recipe_ingredients
CREATE POLICY "Authenticated users can read recipe ingredients" ON public.recipe_ingredients FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins and managers can insert recipe ingredients" ON public.recipe_ingredients FOR INSERT TO authenticated WITH CHECK (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role));
CREATE POLICY "Admins and managers can update recipe ingredients" ON public.recipe_ingredients FOR UPDATE TO authenticated USING (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role));
CREATE POLICY "Admins can delete recipe ingredients" ON public.recipe_ingredients FOR DELETE TO authenticated USING (has_role(auth.uid(), 'admin'::app_role));

-- RLS: sales_item_lines (location-scoped read)
CREATE POLICY "Users can read sales items for their locations" ON public.sales_item_lines FOR SELECT TO authenticated USING (has_role(auth.uid(), 'admin'::app_role) OR user_has_location_access(auth.uid(), location));
CREATE POLICY "Admins and managers can insert sales items" ON public.sales_item_lines FOR INSERT TO authenticated WITH CHECK (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role));

-- RLS: theoretical_consumption (location-scoped read)
CREATE POLICY "Users can read theoretical consumption for their locations" ON public.theoretical_consumption FOR SELECT TO authenticated USING (has_role(auth.uid(), 'admin'::app_role) OR user_has_location_access(auth.uid(), location));
CREATE POLICY "Admins and managers can insert theoretical consumption" ON public.theoretical_consumption FOR INSERT TO authenticated WITH CHECK (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role));
CREATE POLICY "Admins can delete theoretical consumption" ON public.theoretical_consumption FOR DELETE TO authenticated USING (has_role(auth.uid(), 'admin'::app_role));

-- Add movement_type value for sale_usage
ALTER TYPE public.movement_type ADD VALUE IF NOT EXISTS 'sale_usage';
ALTER TYPE public.movement_type ADD VALUE IF NOT EXISTS 'waste';
