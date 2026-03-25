import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useLoginHistory } from "@/hooks/useLoginHistory";
import { useAllUsersWithLocations } from "@/hooks/useUserLocations";
import { Loader2, History, Clock } from "lucide-react";
import { format, formatDistanceToNow } from "date-fns";
import { Badge } from "@/components/ui/badge";
import { useState } from "react";

export function LoginHistoryCard() {
  const { data: logins, isLoading } = useLoginHistory();
  const { data: users } = useAllUsersWithLocations();
  const [showAll, setShowAll] = useState(false);

  // Build a map of user_id -> display info
  const userMap = new Map<string, { name: string; role: string | null }>();
  users?.forEach((u) => {
    userMap.set(u.user_id, { name: u.display_name || u.email || "Unknown", role: u.role });
  });

  // Group logins by user, showing last login per user
  const lastLoginByUser = new Map<string, { logged_in_at: string; email: string | null; count: number }>();
  logins?.forEach((login) => {
    const existing = lastLoginByUser.get(login.user_id);
    if (!existing) {
      lastLoginByUser.set(login.user_id, { logged_in_at: login.logged_in_at, email: login.email, count: 1 });
    } else {
      existing.count += 1;
    }
  });

  const displayLogins = showAll ? logins : logins?.slice(0, 20);

  if (isLoading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <History className="h-5 w-5" />
          Login Activity
        </CardTitle>
        <CardDescription>
          Track when users sign in to the dashboard
        </CardDescription>
      </CardHeader>
      <CardContent>
        {/* Summary: Last login per user */}
        <div className="mb-6">
          <h3 className="text-sm font-semibold text-muted-foreground mb-3">LAST SEEN</h3>
          <div className="grid gap-2">
            {Array.from(lastLoginByUser.entries()).map(([userId, info]) => {
              const user = userMap.get(userId);
              const roleBadge = user?.role === "admin" ? "bg-primary/10 text-primary" : 
                               user?.role === "manager" ? "bg-blue-500/10 text-blue-600 dark:text-blue-400" : 
                               "bg-muted text-muted-foreground";
              return (
                <div key={userId} className="flex items-center justify-between p-3 rounded-lg bg-muted/30 border border-border/50">
                  <div className="flex items-center gap-3">
                    <div>
                      <p className="text-sm font-medium">{user?.name || info.email || "Unknown"}</p>
                      {user?.role && (
                        <Badge variant="outline" className={`text-xs mt-0.5 ${roleBadge}`}>
                          {user.role}
                        </Badge>
                      )}
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-medium">
                      {formatDistanceToNow(new Date(info.logged_in_at), { addSuffix: true })}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {info.count} login{info.count !== 1 ? "s" : ""} total
                    </p>
                  </div>
                </div>
              );
            })}
            {lastLoginByUser.size === 0 && (
              <p className="text-sm text-muted-foreground italic">No login activity recorded yet. Logins will be tracked from now on.</p>
            )}
          </div>
        </div>

        {/* Recent activity log */}
        {logins && logins.length > 0 && (
          <div>
            <h3 className="text-sm font-semibold text-muted-foreground mb-3">RECENT ACTIVITY</h3>
            <div className="space-y-1">
              {displayLogins?.map((login) => {
                const user = userMap.get(login.user_id);
                return (
                  <div key={login.id} className="flex items-center justify-between py-2 px-3 rounded hover:bg-muted/30 transition-colors">
                    <div className="flex items-center gap-2">
                      <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                      <span className="text-sm">{user?.name || login.email || "Unknown"}</span>
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {format(new Date(login.logged_in_at), "MMM d, yyyy 'at' HH:mm")}
                    </span>
                  </div>
                );
              })}
            </div>
            {!showAll && logins.length > 20 && (
              <button
                onClick={() => setShowAll(true)}
                className="mt-3 text-sm text-primary hover:underline"
              >
                Show all {logins.length} entries
              </button>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
