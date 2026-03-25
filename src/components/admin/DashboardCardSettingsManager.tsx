import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Loader2, LayoutDashboard } from "lucide-react";
import { useAllUsersWithLocations } from "@/hooks/useUserLocations";
import { useAllCardSettings, useUpdateCardSettings, CardSettings } from "@/hooks/useDashboardCardSettings";
import { toast } from "sonner";

const CARD_OPTIONS: { key: keyof CardSettings; label: string }[] = [
  { key: "show_quick_stats", label: "Quick Stats" },
  { key: "show_sales_overview", label: "Sales Overview" },
  { key: "show_sales_chart", label: "Sales Chart" },
  { key: "show_cogs", label: "Supplier Expenses" },
  { key: "show_break_even", label: "Break Even" },
  { key: "show_labor_analytics", label: "Labor Analytics" },
  { key: "show_schedule", label: "Schedule" },
  { key: "show_profit_loss", label: "Profit / Loss" },
];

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

const ROLE_COLORS: Record<string, string> = {
  super_admin: "bg-primary text-primary-foreground",
  admin: "bg-destructive/20 text-destructive",
  manager: "bg-accent text-accent-foreground",
  staff: "bg-muted text-muted-foreground",
};

export function DashboardCardSettingsManager() {
  const { data: users, isLoading: usersLoading } = useAllUsersWithLocations();
  const { data: allSettings, isLoading: settingsLoading } = useAllCardSettings();
  const updateSettings = useUpdateCardSettings();

  const isLoading = usersLoading || settingsLoading;

  // Filter to only show non-super_admin users (managers & staff mainly, admins too)
  const editableUsers = users?.filter(u => u.role !== "super_admin") || [];

  // Build settings map by user_id
  const settingsMap = new Map<string, CardSettings>();
  allSettings?.forEach((s: any) => {
    settingsMap.set(s.user_id, {
      show_sales_overview: s.show_sales_overview,
      show_sales_chart: s.show_sales_chart,
      show_cogs: s.show_cogs,
      show_break_even: s.show_break_even,
      show_labor_analytics: s.show_labor_analytics,
      show_schedule: s.show_schedule,
      show_quick_stats: s.show_quick_stats,
      show_profit_loss: s.show_profit_loss,
    });
  });

  const getUserSettings = (userId: string): CardSettings => {
    return settingsMap.get(userId) || DEFAULT_SETTINGS;
  };

  const handleToggle = async (userId: string, key: keyof CardSettings, currentValue: boolean) => {
    try {
      const current = getUserSettings(userId);
      await updateSettings.mutateAsync({
        userId,
        settings: { ...current, [key]: !currentValue },
      });
      toast.success("Card visibility updated");
    } catch (e) {
      toast.error("Failed to update settings");
    }
  };

  if (isLoading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <LayoutDashboard className="h-5 w-5 text-primary" />
          <CardTitle className="text-base">Dashboard Card Visibility</CardTitle>
        </div>
        <p className="text-xs text-muted-foreground">
          Choose which dashboard cards each user can see
        </p>
      </CardHeader>
      <CardContent className="space-y-6">
        {editableUsers.length === 0 ? (
          <p className="text-sm text-muted-foreground">No users to configure</p>
        ) : (
          editableUsers.map((user) => {
            const settings = getUserSettings(user.user_id);
            return (
              <div key={user.user_id} className="space-y-3 rounded-lg border border-border p-4">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium text-foreground">
                    {user.display_name || user.email}
                  </span>
                  {user.role && (
                    <Badge variant="outline" className={ROLE_COLORS[user.role] || ""}>
                      {user.role}
                    </Badge>
                  )}
                </div>
                {user.email && user.display_name && (
                  <p className="text-xs text-muted-foreground">{user.email}</p>
                )}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {CARD_OPTIONS.map((option) => (
                    <div key={option.key} className="flex items-center gap-2">
                      <Switch
                        id={`${user.user_id}-${option.key}`}
                        checked={settings[option.key]}
                        onCheckedChange={() => handleToggle(user.user_id, option.key, settings[option.key])}
                        disabled={updateSettings.isPending}
                      />
                      <Label
                        htmlFor={`${user.user_id}-${option.key}`}
                        className="text-xs cursor-pointer"
                      >
                        {option.label}
                      </Label>
                    </div>
                  ))}
                </div>
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
