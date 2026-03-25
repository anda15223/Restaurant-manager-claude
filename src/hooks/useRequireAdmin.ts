import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

export function useRequireAdmin() {
  const { user } = useAuth();

  const { data: hasAccess = false, isLoading } = useQuery({
    queryKey: ["require_admin_access", user?.id],
    queryFn: async () => {
      if (!user?.id) return false;
      const { data } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id)
        .in("role", ["admin", "super_admin"]);
      return (data && data.length > 0) || false;
    },
    enabled: !!user?.id,
  });

  return { hasAccess, isLoading };
}
