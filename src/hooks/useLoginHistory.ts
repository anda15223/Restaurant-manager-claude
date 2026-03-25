import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

interface LoginRecord {
  id: string;
  user_id: string;
  email: string | null;
  logged_in_at: string;
  ip_address: string | null;
  user_agent: string | null;
}

export function useLoginHistory() {
  return useQuery({
    queryKey: ["login-history"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("login_history")
        .select("*")
        .order("logged_in_at", { ascending: false })
        .limit(200);

      if (error) throw error;
      return data as LoginRecord[];
    },
  });
}
