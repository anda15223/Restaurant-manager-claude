-- Update supplier_expenses RLS policy to restrict access to managers and admins only
DROP POLICY IF EXISTS "Authenticated users can read supplier_expenses" ON public.supplier_expenses;

CREATE POLICY "Managers and admins can read supplier_expenses"
  ON public.supplier_expenses
  FOR SELECT
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'manager') OR 
    public.has_role(auth.uid(), 'admin')
  );