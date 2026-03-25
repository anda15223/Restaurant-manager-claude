import { useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";

export function usePosSync(intervalMs: number = 60000) {
  const queryClient = useQueryClient();
  const lastSyncRef = useRef<Date | null>(null);

  useEffect(() => {
    const syncPos = async () => {
      try {
        console.log("[POS Sync] Starting automatic sync...");
        
        const { data, error } = await supabase.functions.invoke("sync-pos", {
          body: { mode: "today" },
        });

        if (error) {
          console.error("[POS Sync] Error:", error);
          return;
        }

        lastSyncRef.current = new Date();
        console.log("[POS Sync] Success:", data?.summary);

        // Invalidate sales queries to refresh the dashboard
        queryClient.invalidateQueries({ queryKey: ["sales"] });
        queryClient.invalidateQueries({ queryKey: ["hourly-sales"] });
        queryClient.invalidateQueries({ queryKey: ["sales-item-lines"] });
      } catch (err) {
        console.error("[POS Sync] Unexpected error:", err);
      }
    };

    // Initial sync on mount
    syncPos();

    // Set up interval for automatic sync
    const intervalId = setInterval(syncPos, intervalMs);

    return () => {
      clearInterval(intervalId);
    };
  }, [intervalMs, queryClient]);

  return { lastSync: lastSyncRef.current };
}
