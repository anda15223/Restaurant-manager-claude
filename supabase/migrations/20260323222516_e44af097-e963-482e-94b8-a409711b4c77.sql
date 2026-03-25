
CREATE TABLE public.recipe_imports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipe_id uuid REFERENCES public.recipes(id) ON DELETE SET NULL,
  source_type text NOT NULL DEFAULT 'text',
  original_text text,
  uploaded_file_url text,
  ai_parse_status text NOT NULL DEFAULT 'pending',
  parsed_instructions text,
  parsed_notes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.recipe_import_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  import_id uuid NOT NULL REFERENCES public.recipe_imports(id) ON DELETE CASCADE,
  raw_line_text text,
  parsed_name text,
  qty numeric,
  unit text,
  line_type text NOT NULL DEFAULT 'ingredient',
  suggested_product_id uuid REFERENCES public.products(id),
  linked_product_id uuid REFERENCES public.products(id),
  confidence_score numeric,
  review_status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.recipe_imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recipe_import_lines ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can manage recipe imports"
  ON public.recipe_imports FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Authenticated users can manage recipe import lines"
  ON public.recipe_import_lines FOR ALL TO authenticated USING (true) WITH CHECK (true);
