-- Create sales table for tracking sales data
CREATE TABLE public.sales (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  hour INTEGER CHECK (hour >= 0 AND hour <= 23),
  amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  location TEXT NOT NULL DEFAULT 'Aarhus (Gaia)',
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Create suppliers table
CREATE TABLE public.suppliers (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Create supplier_expenses table for tracking COGS
CREATE TABLE public.supplier_expenses (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  supplier_id UUID REFERENCES public.suppliers(id) ON DELETE CASCADE NOT NULL,
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  description TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Create labor_costs table
CREATE TABLE public.labor_costs (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  total_cost DECIMAL(12,2) NOT NULL DEFAULT 0,
  location TEXT NOT NULL DEFAULT 'Aarhus (Gaia)',
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Create staff table
CREATE TABLE public.staff (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  hourly_rate DECIMAL(8,2) DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Create schedules table
CREATE TABLE public.schedules (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  staff_id UUID REFERENCES public.staff(id) ON DELETE CASCADE NOT NULL,
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  is_active BOOLEAN DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS on all tables (public read for dashboard)
ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplier_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.labor_costs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.schedules ENABLE ROW LEVEL SECURITY;

-- Create public read policies (dashboard is public view)
CREATE POLICY "Public read access for sales" ON public.sales FOR SELECT USING (true);
CREATE POLICY "Public read access for suppliers" ON public.suppliers FOR SELECT USING (true);
CREATE POLICY "Public read access for supplier_expenses" ON public.supplier_expenses FOR SELECT USING (true);
CREATE POLICY "Public read access for labor_costs" ON public.labor_costs FOR SELECT USING (true);
CREATE POLICY "Public read access for staff" ON public.staff FOR SELECT USING (true);
CREATE POLICY "Public read access for schedules" ON public.schedules FOR SELECT USING (true);

-- Insert default suppliers
INSERT INTO public.suppliers (name) VALUES 
  ('BC Catering'),
  ('Inco'),
  ('Samhandel'),
  ('Jeka');

-- Insert sample staff
INSERT INTO public.staff (name, role, hourly_rate) VALUES
  ('Sorin Dumitru', 'Chef', 180),
  ('Repetto Belen', 'Server', 140),
  ('Maria Jensen', 'Bartender', 150),
  ('Lars Nielsen', 'Host', 130);

-- Enable realtime for live updates
ALTER PUBLICATION supabase_realtime ADD TABLE public.sales;
ALTER PUBLICATION supabase_realtime ADD TABLE public.supplier_expenses;
ALTER PUBLICATION supabase_realtime ADD TABLE public.schedules;

-- Create function to update timestamps
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

-- Create triggers for automatic timestamp updates
CREATE TRIGGER update_sales_updated_at BEFORE UPDATE ON public.sales
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_supplier_expenses_updated_at BEFORE UPDATE ON public.supplier_expenses
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();