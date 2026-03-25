
-- 1. Create orgs table
CREATE TABLE public.orgs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text UNIQUE,
  logo_url text,
  currency text NOT NULL DEFAULT 'DKK',
  timezone text NOT NULL DEFAULT 'Europe/Copenhagen',
  plan text NOT NULL DEFAULT 'trial',
  trial_ends_at timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Create org_members table
CREATE TABLE public.org_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.orgs(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'staff',
  invited_by uuid,
  invited_at timestamptz,
  accepted_at timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(org_id, user_id)
);

-- 3. Create org_invitations table
CREATE TABLE public.org_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.orgs(id) ON DELETE CASCADE,
  email text NOT NULL,
  role text NOT NULL DEFAULT 'staff',
  token text UNIQUE DEFAULT encode(gen_random_bytes(32), 'hex'),
  invited_by uuid,
  expires_at timestamptz DEFAULT (now() + interval '7 days'),
  accepted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Create has_org_role security definer function
CREATE OR REPLACE FUNCTION public.has_org_role(_user_id uuid, _org_id uuid, _role text DEFAULT NULL)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.org_members
    WHERE user_id = _user_id
      AND org_id = _org_id
      AND is_active = true
      AND (_role IS NULL OR role = _role)
  )
$$;

-- 5. Helper: get user's org IDs
CREATE OR REPLACE FUNCTION public.get_user_org_ids(_user_id uuid)
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT org_id
  FROM public.org_members
  WHERE user_id = _user_id
    AND is_active = true
$$;

-- 6. Enable RLS on all three tables
ALTER TABLE public.orgs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.org_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.org_invitations ENABLE ROW LEVEL SECURITY;

-- 7. RLS for orgs: members can read their orgs, owners can update
CREATE POLICY "Members can read own orgs" ON public.orgs
  FOR SELECT TO authenticated
  USING (id IN (SELECT get_user_org_ids(auth.uid())));

CREATE POLICY "Owners can update own org" ON public.orgs
  FOR UPDATE TO authenticated
  USING (has_org_role(auth.uid(), id, 'owner'));

CREATE POLICY "Authenticated users can create orgs" ON public.orgs
  FOR INSERT TO authenticated
  WITH CHECK (true);

-- 8. RLS for org_members: members can see co-members, owners/admins can manage
CREATE POLICY "Members can read co-members" ON public.org_members
  FOR SELECT TO authenticated
  USING (org_id IN (SELECT get_user_org_ids(auth.uid())));

CREATE POLICY "Owners and admins can insert members" ON public.org_members
  FOR INSERT TO authenticated
  WITH CHECK (
    has_org_role(auth.uid(), org_id, 'owner')
    OR has_org_role(auth.uid(), org_id, 'admin')
  );

CREATE POLICY "Owners can update members" ON public.org_members
  FOR UPDATE TO authenticated
  USING (has_org_role(auth.uid(), org_id, 'owner') OR has_org_role(auth.uid(), org_id, 'admin'));

CREATE POLICY "Owners can delete members" ON public.org_members
  FOR DELETE TO authenticated
  USING (has_org_role(auth.uid(), org_id, 'owner'));

-- 9. RLS for org_invitations
CREATE POLICY "Members can read org invitations" ON public.org_invitations
  FOR SELECT TO authenticated
  USING (org_id IN (SELECT get_user_org_ids(auth.uid())));

CREATE POLICY "Owners and admins can create invitations" ON public.org_invitations
  FOR INSERT TO authenticated
  WITH CHECK (
    has_org_role(auth.uid(), org_id, 'owner')
    OR has_org_role(auth.uid(), org_id, 'admin')
  );

CREATE POLICY "Owners can delete invitations" ON public.org_invitations
  FOR DELETE TO authenticated
  USING (has_org_role(auth.uid(), org_id, 'owner'));

-- 10. Updated_at trigger for orgs
CREATE TRIGGER update_orgs_updated_at
  BEFORE UPDATE ON public.orgs
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();
