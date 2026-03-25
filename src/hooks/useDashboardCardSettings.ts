import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

export interface CardSettings {
  show_sales_overview: boolean;
  show_sales_chart: boolean;
  show_cogs: boolean;
  show_break_even: boolean;
  show_labor_analytics: boolean;
  show_schedule: boolean;
  show_quick_stats: boolean;
  show_profit_loss: boolean;
}

const DEFAULT_SETTINGS: CardSettings = {
  show_sales_overview: true,
  show_sales_chart: true,
  show_cogs: true,
  show_break_even: true,
  show_labor_analytics: true,
  show_schedule: true,
  show_quick_stats: true,
  show_profit_loss: false,
};

// Fetch current user's card settings
export function useMyCardSettings() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["my-card-settings", user?.id],
    queryFn: async (): Promise<CardSettings> => {
      if (!user) return DEFAULT_SETTINGS;

      const { data, error } = await supabase
        .from("dashboard_card_settings")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle();

      if (error) throw error;
      if (!data) return DEFAULT_SETTINGS;

      return {
        show_sales_overview: data.show_sales_overview,
        show_sales_chart: data.show_sales_chart,
        show_cogs: data.show_cogs,
        show_break_even: data.show_break_even,
        show_labor_analytics: data.show_labor_analytics,
        show_schedule: data.show_schedule,
        show_quick_stats: data.show_quick_stats,
        show_profit_loss: data.show_profit_loss,
      };
    },
    enabled: !!user,
  });
}

// Fetch card settings for a specific user (super_admin only)
export function useUserCardSettings(userId: string) {
  return useQuery({
    queryKey: ["user-card-settings", userId],
    queryFn: async (): Promise<CardSettings> => {
      const { data, error } = await supabase
        .from("dashboard_card_settings")
        .select("*")
        .eq("user_id", userId)
        .maybeSingle();

      if (error) throw error;
      if (!data) return DEFAULT_SETTINGS;

      return {
        show_sales_overview: data.show_sales_overview,
        show_sales_chart: data.show_sales_chart,
        show_cogs: data.show_cogs,
        show_break_even: data.show_break_even,
        show_labor_analytics: data.show_labor_analytics,
        show_schedule: data.show_schedule,
        show_quick_stats: data.show_quick_stats,
        show_profit_loss: data.show_profit_loss,
      };
    },
    enabled: !!userId,
  });
}

// Fetch all users' card settings (super_admin only)
export function useAllCardSettings() {
  return useQuery({
    queryKey: ["all-card-settings"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("dashboard_card_settings")
        .select("*");

      if (error) throw error;
      return data || [];
    },
  });
}

// Upsert card settings for a user (super_admin only)
export function useUpdateCardSettings() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      userId,
      settings,
    }: {
      userId: string;
      settings: Partial<CardSettings>;
    }) => {
      const { error } = await supabase
        .from("dashboard_card_settings")
        .upsert(
          { user_id: userId, ...settings },
          { onConflict: "user_id" }
        );

      if (error) throw error;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["user-card-settings", variables.userId] });
      queryClient.invalidateQueries({ queryKey: ["all-card-settings"] });
      queryClient.invalidateQueries({ queryKey: ["my-card-settings"] });
    },
  });
}
