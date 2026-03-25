
-- Storage groups: named groups of locations sharing physical storage
CREATE TABLE public.storage_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.storage_groups ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can manage storage groups" ON public.storage_groups
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Authenticated users can read storage groups" ON public.storage_groups
  FOR SELECT TO authenticated
  USING (true);

-- Which locations belong to which storage group
CREATE TABLE public.storage_group_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  storage_group_id uuid NOT NULL REFERENCES public.storage_groups(id) ON DELETE CASCADE,
  location_id uuid NOT NULL REFERENCES public.locations(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (storage_group_id, location_id)
);

ALTER TABLE public.storage_group_members ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can manage storage group members" ON public.storage_group_members
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Authenticated users can read storage group members" ON public.storage_group_members
  FOR SELECT TO authenticated
  USING (true);

-- Zones within a storage group (e.g. Cage 1, Cage 2, Fridge, Freezer)
CREATE TABLE public.storage_zones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  storage_group_id uuid NOT NULL REFERENCES public.storage_groups(id) ON DELETE CASCADE,
  name text NOT NULL,
  sort_order int NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.storage_zones ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can manage storage zones" ON public.storage_zones
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Authenticated users can read storage zones" ON public.storage_zones
  FOR SELECT TO authenticated
  USING (true);

-- Shared count sessions
CREATE TABLE public.shared_count_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  storage_group_id uuid NOT NULL REFERENCES public.storage_groups(id),
  date date NOT NULL DEFAULT CURRENT_DATE,
  status text NOT NULL DEFAULT 'counting',
  counted_by uuid,
  allocated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

ALTER TABLE public.shared_count_sessions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins and managers can manage count sessions" ON public.shared_count_sessions
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role));

CREATE POLICY "Staff can read and insert count sessions for their locations" ON public.shared_count_sessions
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM storage_group_members sgm
    WHERE sgm.storage_group_id = shared_count_sessions.storage_group_id
    AND user_has_location_id_access(auth.uid(), sgm.location_id)
  ));

CREATE POLICY "Staff can insert count sessions for their locations" ON public.shared_count_sessions
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1 FROM storage_group_members sgm
    WHERE sgm.storage_group_id = shared_count_sessions.storage_group_id
    AND user_has_location_id_access(auth.uid(), sgm.location_id)
  ));

-- Shared count entries (per product per zone)
CREATE TABLE public.shared_count_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.shared_count_sessions(id) ON DELETE CASCADE,
  storage_zone_id uuid NOT NULL REFERENCES public.storage_zones(id),
  product_id uuid NOT NULL REFERENCES public.products(id),
  quantity numeric NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (session_id, storage_zone_id, product_id)
);

ALTER TABLE public.shared_count_entries ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins and managers can manage count entries" ON public.shared_count_entries
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role));

CREATE POLICY "Staff can read count entries for their sessions" ON public.shared_count_entries
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM shared_count_sessions scs
    JOIN storage_group_members sgm ON sgm.storage_group_id = scs.storage_group_id
    WHERE scs.id = shared_count_entries.session_id
    AND user_has_location_id_access(auth.uid(), sgm.location_id)
  ));

CREATE POLICY "Staff can insert count entries" ON public.shared_count_entries
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1 FROM shared_count_sessions scs
    JOIN storage_group_members sgm ON sgm.storage_group_id = scs.storage_group_id
    WHERE scs.id = shared_count_entries.session_id
    AND user_has_location_id_access(auth.uid(), sgm.location_id)
  ));

-- Allocation of counted quantities to locations after count
CREATE TABLE public.count_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.shared_count_sessions(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id),
  location_id uuid NOT NULL REFERENCES public.locations(id),
  allocated_qty numeric NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (session_id, product_id, location_id)
);

ALTER TABLE public.count_allocations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins and managers can manage allocations" ON public.count_allocations
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role));

CREATE POLICY "Users can read allocations for their locations" ON public.count_allocations
  FOR SELECT TO authenticated
  USING (user_has_location_id_access(auth.uid(), location_id));
