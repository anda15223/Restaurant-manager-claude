
CREATE TABLE public.purchase_line_items (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  purchase_id uuid NOT NULL REFERENCES public.purchases(id) ON DELETE CASCADE,
  description text NOT NULL,
  quantity numeric NULL,
  unit text NULL,
  unit_price numeric NULL,
  total_price numeric NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

ALTER TABLE public.purchase_line_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Same access as purchases for select" ON public.purchase_line_items
FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM public.purchases p
    WHERE p.id = purchase_line_items.purchase_id
    AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role) OR user_has_location_access(auth.uid(), p.location))
  )
);

CREATE POLICY "Admins and managers can insert line items" ON public.purchase_line_items
FOR INSERT WITH CHECK (
  has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role)
);

CREATE POLICY "Admins and managers can update line items" ON public.purchase_line_items
FOR UPDATE USING (
  has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role)
);

CREATE POLICY "Admins can delete line items" ON public.purchase_line_items
FOR DELETE USING (
  has_role(auth.uid(), 'admin'::app_role)
);

CREATE INDEX idx_purchase_line_items_purchase_id ON public.purchase_line_items(purchase_id);
