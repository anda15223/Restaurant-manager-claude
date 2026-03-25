import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ClipboardList, Loader2 } from "lucide-react";
import { format } from "date-fns";

const ACTION_LABELS: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  create_user: { label: "Created User", variant: "default" },
  delete_user: { label: "Deleted User", variant: "destructive" },
  update_role: { label: "Changed Role", variant: "secondary" },
  reset_password: { label: "Reset Password", variant: "outline" },
};

export function AuditLogCard() {
  const { data: logs, isLoading } = useQuery({
    queryKey: ["admin-audit-log"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("admin_audit_log")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return data;
    },
  });

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <ClipboardList className="h-4 w-4 text-primary" />
          Admin Audit Log
        </CardTitle>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : !logs?.length ? (
          <p className="text-sm text-muted-foreground text-center py-6">
            No admin actions recorded yet.
          </p>
        ) : (
          <ScrollArea className="h-[320px]">
            <div className="space-y-3">
              {logs.map((log) => {
                const actionInfo = ACTION_LABELS[log.action] || { label: log.action, variant: "outline" as const };
                const details = log.details as Record<string, unknown> | null;
                return (
                  <div
                    key={log.id}
                    className="flex items-start justify-between gap-3 rounded-lg border p-3 text-sm"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Badge variant={actionInfo.variant}>{actionInfo.label}</Badge>
                        {log.target_email && (
                          <span className="text-muted-foreground truncate">
                            {log.target_email}
                          </span>
                        )}
                      </div>
                      {details && Object.keys(details).length > 0 && (
                        <p className="text-xs text-muted-foreground">
                          {details.new_role && `New role: ${details.new_role}`}
                          {details.role && `Role: ${details.role}`}
                          {details.display_name && ` • ${details.display_name}`}
                        </p>
                      )}
                    </div>
                    <time className="text-xs text-muted-foreground whitespace-nowrap">
                      {format(new Date(log.created_at), "dd MMM HH:mm")}
                    </time>
                  </div>
                );
              })}
            </div>
          </ScrollArea>
        )}
      </CardContent>
    </Card>
  );
}
