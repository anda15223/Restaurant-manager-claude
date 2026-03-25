import { useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";

export function usePlandaySync(intervalMs: number = 300000) {
  const queryClient = useQueryClient();
  const lastSyncRef = useRef<Date | null>(null);
  const hasInitialSyncRef = useRef(false);

  useEffect(() => {
    const syncPlanday = async (mode: "today" | "year" = "today") => {
      try {
        console.log(`[Planday Sync] Starting sync (mode: ${mode})...`);
        
        const { data, error } = await supabase.functions.invoke("sync-planday", {
          body: { mode },
        });

        if (error) {
          console.error("[Planday Sync] Error:", error);
          return;
        }

        lastSyncRef.current = new Date();
        console.log("[Planday Sync] Success:", data?.summary);

        // Invalidate queries to refresh the dashboard
        queryClient.invalidateQueries({ queryKey: ["schedule"] });
        queryClient.invalidateQueries({ queryKey: ["labor-costs"] });
      } catch (err) {
        console.error("[Planday Sync] Unexpected error:", err);
      }
    };

    // Initial sync with "year" mode to get all labor data
    if (!hasInitialSyncRef.current) {
      hasInitialSyncRef.current = true;
      syncPlanday("year");
    }

    // Set up interval for automatic sync (every 5 minutes for schedules - "today" mode)
    const intervalId = setInterval(() => syncPlanday("today"), intervalMs);

    return () => {
      clearInterval(intervalId);
    };
  }, [intervalMs, queryClient]);

  return { lastSync: lastSyncRef.current };
}
