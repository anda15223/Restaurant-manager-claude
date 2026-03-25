
-- Junction table: which recipes are active at which locations
CREATE TABLE public.location_recipes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id uuid NOT NULL REFERENCES public.locations(id) ON DELETE CASCADE,
  recipe_id uuid NOT NULL REFERENCES public.recipes(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (location_id, recipe_id)
);

ALTER TABLE public.location_recipes ENABLE ROW LEVEL SECURITY;

-- Read: all authenticated users
CREATE POLICY "Authenticated users can read location_recipes"
  ON public.location_recipes FOR SELECT TO authenticated
  USING (true);

-- Insert: admins and managers
CREATE POLICY "Admins and managers can insert location_recipes"
  ON public.location_recipes FOR INSERT TO authenticated
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role));

-- Delete: admins and managers
CREATE POLICY "Admins and managers can delete location_recipes"
  ON public.location_recipes FOR DELETE TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role));
