import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface CostCenter {
  id: string;
  name: string;
  type: string;
  created_at: string;
}

export function useCostCenters() {
  return useQuery({
    queryKey: ["cost_centers"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("cost_centers")
        .select("*")
        .order("name");
      if (error) throw error;
      return data as CostCenter[];
    },
  });
}
