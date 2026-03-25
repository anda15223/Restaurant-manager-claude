
-- Add recipe type and yield_portions to recipes table
ALTER TABLE public.recipes ADD COLUMN IF NOT EXISTS type text NOT NULL DEFAULT 'portion';
ALTER TABLE public.recipes ADD COLUMN IF NOT EXISTS yield_portions numeric NULL;

-- Add sub_recipe_id to recipe_ingredients for nested recipes
ALTER TABLE public.recipe_ingredients ALTER COLUMN product_id DROP NOT NULL;
ALTER TABLE public.recipe_ingredients ADD COLUMN IF NOT EXISTS sub_recipe_id uuid REFERENCES public.recipes(id) ON DELETE CASCADE NULL;

-- Add constraint: either product_id or sub_recipe_id must be set
ALTER TABLE public.recipe_ingredients ADD CONSTRAINT ingredient_product_or_recipe 
  CHECK (
    (product_id IS NOT NULL AND sub_recipe_id IS NULL) OR 
    (product_id IS NULL AND sub_recipe_id IS NOT NULL)
  );
