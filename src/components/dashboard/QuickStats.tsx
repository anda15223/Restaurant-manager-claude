import { useState } from "react";
import { Users, Utensils, Clock, TrendingUp } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { SalesData, ScheduleEntry } from "@/hooks/useDashboardData";
import { format } from "date-fns";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface QuickStatsProps {
  salesData?: SalesData;
  scheduleEntries?: ScheduleEntry[];
  location?: string;
  selectedDate?: Date;
}

export function QuickStats({ salesData, scheduleEntries, location = "Gaia Aarhus", selectedDate }: QuickStatsProps) {
  const [showSchedule, setShowSchedule] = useState(false);
  const [showOrders, setShowOrders] = useState(false);

  const dateStr = format(selectedDate || new Date(), "yyyy-MM-dd");

  const { data: itemLines } = useQuery({
    queryKey: ["sales-item-lines", dateStr, location],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("sales_item_lines")
        .select("pos_item_name, quantity, unit_price, total_price")
        .eq("location", location)
        .eq("date", dateStr)
        .order("total_price", { ascending: false });
      if (error) throw error;
      return data || [];
    },
    enabled: showOrders,
  });

  const totalScheduled = scheduleEntries?.length || 0;
  const activeStaff = scheduleEntries?.filter(e => e.isActive).length || 0;

  const avgOrderValue = salesData && salesData.ordersToday > 0 
    ? Math.round(salesData.today / salesData.ordersToday) 
    : 0;

  const stats = [
    { 
      icon: Users, 
      label: "Staff on duty", 
      value: activeStaff.toString(), 
      subtext: `of ${totalScheduled} scheduled`,
      onClick: () => setShowSchedule(true),
    },
    { 
      icon: Utensils, 
      label: "Orders today", 
      value: salesData?.ordersToday?.toLocaleString("da-DK") || "0", 
      subtext: salesData?.ordersWeek ? `${salesData.ordersWeek.toLocaleString("da-DK")} this week` : "Loading...",
      onClick: () => setShowOrders(true),
    },
    { 
      icon: Clock, 
      label: "Avg order value", 
      value: avgOrderValue > 0 ? `${avgOrderValue} kr` : "-", 
      subtext: "Per order today",
    },
    { 
      icon: TrendingUp, 
      label: "Orders this month", 
      value: salesData?.ordersMonth?.toLocaleString("da-DK") || "0", 
      subtext: salesData?.ordersYear ? `${salesData.ordersYear.toLocaleString("da-DK")} YTD` : "Loading...",
    },
  ];

  const activeEntries = scheduleEntries?.filter(e => e.isActive) || [];
  const inactiveEntries = scheduleEntries?.filter(e => !e.isActive) || [];

  const itemTotal = itemLines?.reduce((sum, i) => sum + (i.total_price || 0), 0) || 0;
  const itemQtyTotal = itemLines?.reduce((sum, i) => sum + (i.quantity || 0), 0) || 0;

  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map((stat, index) => (
          <div
            key={stat.label}
            onClick={stat.onClick}
            className={`group flex items-center gap-3 rounded-xl border border-border/50 bg-card/50 p-4 transition-all duration-300 hover:border-primary/30 hover:bg-card ${stat.onClick ? "cursor-pointer" : ""}`}
            style={{ animationDelay: `${index * 50}ms` }}
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary transition-colors group-hover:bg-primary/20">
              <stat.icon className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-lg font-bold text-foreground">{stat.value}</p>
              <p className="truncate text-xs text-muted-foreground">{stat.label}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Staff Schedule Dialog */}
      <Dialog open={showSchedule} onOpenChange={setShowSchedule}>
        <DialogContent className="max-w-md max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Users className="h-5 w-5 text-primary" />
              Today's Schedule
            </DialogTitle>
            <p className="text-sm text-muted-foreground">{activeStaff} on shift · {totalScheduled} total</p>
          </DialogHeader>

          {totalScheduled === 0 ? (
            <p className="text-sm text-muted-foreground py-4 text-center">No staff scheduled today.</p>
          ) : (
            <div className="space-y-4">
              {activeEntries.length > 0 && (
                <div>
                  <p className="text-xs font-semibold uppercase text-orange-500 mb-2">On Shift ({activeEntries.length})</p>
                  <div className="space-y-2">
                    {activeEntries.map((entry, i) => (
                      <div key={`active-${i}`} className="flex items-center justify-between rounded-lg border border-orange-300 bg-orange-50 dark:border-orange-500/30 dark:bg-orange-500/10 p-3">
                        <div>
                          <p className="font-medium text-foreground">{entry.name}</p>
                          <p className="text-xs text-muted-foreground">{entry.role}</p>
                        </div>
                        <div className="text-right text-sm">
                          <span className="text-orange-600 dark:text-orange-400 font-medium">{entry.startTime} → {entry.endTime}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {inactiveEntries.length > 0 && (
                <div>
                  <p className="text-xs font-semibold uppercase text-muted-foreground mb-2">Scheduled ({inactiveEntries.length})</p>
                  <div className="space-y-2">
                    {inactiveEntries.map((entry, i) => (
                      <div key={`inactive-${i}`} className="flex items-center justify-between rounded-lg border border-border/50 bg-muted/30 p-3">
                        <div>
                          <p className="font-medium text-foreground">{entry.name}</p>
                          <p className="text-xs text-muted-foreground">{entry.role}</p>
                        </div>
                        <div className="text-right text-sm text-muted-foreground">
                          {entry.startTime} → {entry.endTime}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Orders Today Breakdown Dialog */}
      <Dialog open={showOrders} onOpenChange={setShowOrders}>
        <DialogContent className="max-w-lg max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Utensils className="h-5 w-5 text-primary" />
              Products Sold Today
            </DialogTitle>
            <p className="text-sm text-muted-foreground">
              {itemLines?.length || 0} products · {itemQtyTotal.toLocaleString("da-DK")} items · {itemTotal.toLocaleString("da-DK", { minimumFractionDigits: 2 })} kr
            </p>
          </DialogHeader>

          {!itemLines || itemLines.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4 text-center">
              No item-level data yet. Run a POS sync to populate.
            </p>
          ) : (
            <div className="space-y-1">
              {/* Header */}
              <div className="grid grid-cols-[1fr_50px_60px_70px_50px] gap-2 px-3 py-2 text-xs font-semibold uppercase text-muted-foreground border-b border-border">
                <span>Product</span>
                <span className="text-right">Qty</span>
                <span className="text-right">Price</span>
                <span className="text-right">Total</span>
                <span className="text-right">%</span>
              </div>
              {itemLines.map((item, i) => {
                const pct = itemTotal > 0 ? (Number(item.total_price) / itemTotal) * 100 : 0;
                return (
                  <div
                    key={i}
                    className="grid grid-cols-[1fr_50px_60px_70px_50px] gap-2 px-3 py-2 rounded-lg hover:bg-muted/50 transition-colors text-sm"
                  >
                    <span className="font-medium text-foreground truncate">{item.pos_item_name}</span>
                    <span className="text-right text-muted-foreground">{Number(item.quantity).toLocaleString("da-DK", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}</span>
                    <span className="text-right text-muted-foreground">{Number(item.unit_price).toLocaleString("da-DK", { minimumFractionDigits: 2 })}</span>
                    <span className="text-right font-medium text-foreground">{Number(item.total_price).toLocaleString("da-DK", { minimumFractionDigits: 2 })}</span>
                    <span className="text-right text-muted-foreground">{pct.toFixed(1)}%</span>
                  </div>
                );
              })}
              {/* Footer total */}
              <div className="grid grid-cols-[1fr_50px_60px_70px_50px] gap-2 px-3 py-2 border-t border-border text-sm font-bold">
                <span className="text-foreground">Total</span>
                <span className="text-right text-foreground">{itemQtyTotal.toLocaleString("da-DK", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}</span>
                <span></span>
                <span className="text-right text-foreground">{itemTotal.toLocaleString("da-DK", { minimumFractionDigits: 2 })}</span>
                <span className="text-right text-foreground">100%</span>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
