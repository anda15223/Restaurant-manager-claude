import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

interface Org {
  id: string;
  name: string;
  slug: string | null;
  logo_url: string | null;
  currency: string;
  timezone: string;
  plan: string;
  trial_ends_at: string | null;
  is_active: boolean;
}

interface OrgMember {
  id: string;
  org_id: string;
  user_id: string;
  role: string;
  is_active: boolean;
}

interface OrgContextType {
  org: Org | null;
  orgId: string | null;
  membership: OrgMember | null;
  orgs: Org[];
  isLoading: boolean;
  switchOrg: (orgId: string) => void;
  refetchOrgs: () => void;
}

const OrgContext = createContext<OrgContextType | undefined>(undefined);

const ORG_STORAGE_KEY = "lovable_current_org_id";

export function OrgProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [currentOrgId, setCurrentOrgId] = useState<string | null>(() =>
    localStorage.getItem(ORG_STORAGE_KEY)
  );

  // Fetch all orgs user belongs to
  const { data: memberships = [], isLoading: membershipsLoading } = useQuery({
    queryKey: ["org_members", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("org_members")
        .select("*")
        .eq("user_id", user!.id)
        .eq("is_active", true);
      if (error) throw error;
      return data as OrgMember[];
    },
    enabled: !!user,
  });

  const orgIds = memberships.map((m) => m.org_id);

  const { data: orgs = [], isLoading: orgsLoading } = useQuery({
    queryKey: ["orgs", orgIds],
    queryFn: async () => {
      if (orgIds.length === 0) return [];
      const { data, error } = await supabase
        .from("orgs")
        .select("*")
        .in("id", orgIds);
      if (error) throw error;
      return data as Org[];
    },
    enabled: orgIds.length > 0,
  });

  // Auto-select org if none selected or invalid
  useEffect(() => {
    if (orgs.length > 0 && (!currentOrgId || !orgs.find((o) => o.id === currentOrgId))) {
      const first = orgs[0].id;
      setCurrentOrgId(first);
      localStorage.setItem(ORG_STORAGE_KEY, first);
    }
  }, [orgs, currentOrgId]);

  const switchOrg = (orgId: string) => {
    setCurrentOrgId(orgId);
    localStorage.setItem(ORG_STORAGE_KEY, orgId);
    queryClient.invalidateQueries();
  };

  const refetchOrgs = () => {
    queryClient.invalidateQueries({ queryKey: ["org_members"] });
    queryClient.invalidateQueries({ queryKey: ["orgs"] });
  };

  const org = orgs.find((o) => o.id === currentOrgId) || null;
  const membership = memberships.find((m) => m.org_id === currentOrgId) || null;

  return (
    <OrgContext.Provider
      value={{
        org,
        orgId: currentOrgId,
        membership,
        orgs,
        isLoading: membershipsLoading || orgsLoading,
        switchOrg,
        refetchOrgs,
      }}
    >
      {children}
    </OrgContext.Provider>
  );
}

export function useOrg() {
  const context = useContext(OrgContext);
  if (context === undefined) {
    throw new Error("useOrg must be used within an OrgProvider");
  }
  return context;
}
