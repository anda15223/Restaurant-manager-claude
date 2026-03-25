import { useState, useEffect } from "react";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { LaborCostCard } from "@/components/dashboard/LaborCostCard";
import { GroupScheduleCard } from "@/components/dashboard/GroupScheduleCard";
import { LocationBreakdownCard } from "@/components/dashboard/LocationBreakdownCard";
import { LocationLaborCard } from "@/components/dashboard/LocationLaborCard";
import { BreakEvenCard } from "@/components/dashboard/BreakEvenCard";
import { ProfitLossCard } from "@/components/dashboard/ProfitLossCard";
import { SalesChart } from "@/components/dashboard/SalesChart";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { CardSpinner } from "@/components/ui/spinner";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useGroupSalesData, useGroupSalesBreakdown, ALL_LOCATIONS } from "@/hooks/useGroupSalesData";
import { useGroupMonthlySalesComparison } from "@/hooks/useGroupMonthlySalesComparison";
import { useGroupLaborCosts, useGroupLaborBreakdown, useGroupSchedule, useGroupLaborTotals } from "@/hooks/useGroupLaborData";
import { useGroupProfitData } from "@/hooks/useGroupProfitData";
import { format, isToday, startOfDay } from "date-fns";
import { CalendarIcon, LogOut, Building2, RefreshCw, UserPlus, Shield, Cloud } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/useAuth";
import { useIsAdmin, useIsSuperAdmin, useMyLocations } from "@/hooks/useUserLocations";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CreateUserDialog } from "@/components/admin/CreateUserDialog";
import { usePosSync } from "@/hooks/usePosSync";
import { usePlandaySync } from "@/hooks/usePlandaySync";
import { useMyCardSettings } from "@/hooks/useDashboardCardSettings";

const LOCATION_NAMES: Record<string, string> = {
  "Gaia Aarhus": "Gaia",
  "The Fish Bistro": "Bistro",
  "The Fish Project Helsingor": "Helsingør",
  "The Fish Project Zoo": "Zoo",
  "The Fish Project Reffen": "Reffen",
};

const getFreshToday = () => startOfDay(new Date());

const Group = () => {
  const [selectedDate, setSelectedDate] = useState<Date>(getFreshToday);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSynced, setLastSynced] = useState<Date | null>(null);
  const { signOut } = useAuth();
  const { data: isAdmin } = useIsAdmin();
  const { data: isSuperAdmin } = useIsSuperAdmin();
  const { data: cardSettings } = useMyCardSettings();

  const showCard = (key: keyof typeof cardSettings) => {
    if (isAdmin) return true;
    return cardSettings?.[key] ?? true;
  };
  const { data: myLocations, isLoading: locationsLoading } = useMyLocations();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  // Auto-sync POS data every 60 seconds and Planday every 5 minutes
  usePosSync(60000);
  usePlandaySync(300000);


  const effectiveLocations = isAdmin ? ALL_LOCATIONS : (myLocations || []);

  useEffect(() => {
    setSelectedDate(getFreshToday());
  }, []);

  const handleSync = async () => {
    setIsSyncing(true);
    
    const groupQueryKeys = [
      ["group-sales"],
      ["group-sales-breakdown"],
      ["group-labor-costs"],
      ["group-labor-totals"],
      ["group-labor-breakdown"],
      ["group-schedule"],
    ];
    
    for (const key of groupQueryKeys) {
      queryClient.cancelQueries({ queryKey: key });
    }
    
    let posOk = false;
    let plandayOk = false;

    // Step 1: Sync POS first
    try {
      const posResult = await supabase.functions.invoke("sync-pos", { body: { mode: "today" } });
      if (posResult.error) {
        console.error("POS sync error:", posResult.error);
        toast.error("POS sync failed", { description: posResult.error.message });
      } else {
        posOk = true;
        toast.success("POS data synced", {
          description: `${posResult.data?.summary?.records_count || 0} records`,
        });
        // Refresh sales queries immediately
        queryClient.invalidateQueries({ queryKey: ["group-sales"] });
        queryClient.invalidateQueries({ queryKey: ["group-sales-breakdown"] });
      }
    } catch (err) {
      console.error("POS sync exception:", err);
      toast.error("POS sync failed", { description: "Could not connect" });
    }

    // Step 2: Sync Planday with 30s timeout (may timeout — that's OK)
    try {
      const plandayPromise = supabase.functions.invoke("sync-planday", { body: { mode: "today" } });
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("timeout")), 30000)
      );
      const plandayResult = await Promise.race([plandayPromise, timeoutPromise]);
      if (plandayResult.error) {
        console.error("Planday sync error:", plandayResult.error);
        toast.warning("Planday sync issue", {
          description: "Labor data will update via background sync",
        });
      } else {
        plandayOk = true;
        toast.success("Planday data synced");
        queryClient.invalidateQueries({ queryKey: ["group-labor-costs"] });
        queryClient.invalidateQueries({ queryKey: ["group-labor-totals"] });
        queryClient.invalidateQueries({ queryKey: ["group-labor-breakdown"] });
        queryClient.invalidateQueries({ queryKey: ["group-schedule"] });
      }
    } catch (err) {
      console.error("Planday sync exception:", err);
      toast.warning("Planday sync timed out", {
        description: "Labor data will update via background sync shortly",
      });
    }

    if (posOk || plandayOk) {
      setLastSynced(new Date());
    }

    setIsSyncing(false);
  };

  const { data: salesData, isLoading: salesLoading } = useGroupSalesData(selectedDate, effectiveLocations);
  const { data: breakdown, isLoading: breakdownLoading } = useGroupSalesBreakdown(selectedDate, effectiveLocations);
  const { data: laborMetrics, isLoading: laborLoading } = useGroupLaborCosts(salesData, selectedDate, effectiveLocations);
  const { data: laborBreakdown, isLoading: laborBreakdownLoading } = useGroupLaborBreakdown(selectedDate, effectiveLocations);
  const { data: scheduleEntries, isLoading: scheduleLoading } = useGroupSchedule(selectedDate, effectiveLocations);
  const { data: laborTotals } = useGroupLaborTotals(selectedDate, effectiveLocations);
  const { data: profitData, isLoading: profitLoading } = useGroupProfitData(selectedDate, effectiveLocations);
  const { data: groupMonthlyData, isLoading: groupMonthlyLoading } = useGroupMonthlySalesComparison(effectiveLocations);

  // Build location breakdown for weighted rent calculation
  const locationBreakdownForBreakEven = breakdown 
    ? Object.entries(breakdown).map(([location, data]) => ({
        location,
        revenue: data.month,
      }))
    : [];

  // Determine the header label
  const headerLabel = isAdmin ? "All locations combined" : `${effectiveLocations.length} location${effectiveLocations.length !== 1 ? 's' : ''}`;

  const currentTime = new Date().toLocaleTimeString("en-DK", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  const todayVariance = salesData ? salesData.today - salesData.lastYearSameDay : 0;
  const weekVariance = salesData ? salesData.week - salesData.lastYearSameWeek : 0;
  const monthVariance = salesData ? salesData.month - salesData.lastYearSameMonth : 0;
  const yearVariance = salesData ? salesData.year - salesData.lastYearTotal : 0;

  const dayLabel = isToday(selectedDate) ? "Sales Today" : `Sales ${format(selectedDate, "MMM d")}`;

  const salesMetrics = salesData
    ? [
        { 
          title: dayLabel, 
          value: salesData.today.toLocaleString("da-DK"),
          currentNumeric: salesData.today,
          lastYearValue: salesData.lastYearSameDay.toLocaleString("da-DK"),
          lastYearLabel: "Same day 2025",
          lastYearNumeric: salesData.lastYearSameDay,
          tertiaryValue: salesData.year2024SameDay.toLocaleString("da-DK"),
          tertiaryLabel: "Same day 2024",
          variance: todayVariance, 
          varianceLabel: "vs 2025",
          delay: 0 
        },
        { 
          title: "Sales Week", 
          value: salesData.week.toLocaleString("da-DK"),
          currentNumeric: salesData.week,
          lastYearValue: salesData.lastYearSameWeek.toLocaleString("da-DK"),
          lastYearLabel: "Same week 2025",
          lastYearNumeric: salesData.lastYearSameWeek,
          tertiaryValue: salesData.year2024SameWeek.toLocaleString("da-DK"),
          tertiaryLabel: "Same week 2024",
          variance: weekVariance, 
          varianceLabel: "vs 2025",
          delay: 50 
        },
        { 
          title: "Sales Month", 
          value: salesData.month.toLocaleString("da-DK"),
          currentNumeric: salesData.month,
          lastYearValue: salesData.lastYearSameMonth.toLocaleString("da-DK"),
          lastYearLabel: "Same month 2025",
          lastYearNumeric: salesData.lastYearSameMonth,
          tertiaryValue: salesData.year2024SameMonth.toLocaleString("da-DK"),
          tertiaryLabel: "Same month 2024",
          variance: monthVariance, 
          varianceLabel: "vs 2025",
          delay: 100 
        },
        { 
          title: "Sales Year", 
          value: salesData.year.toLocaleString("da-DK"),
          currentNumeric: salesData.year,
          lastYearValue: salesData.lastYearTotal.toLocaleString("da-DK"),
          lastYearLabel: "Full year 2025",
          lastYearNumeric: salesData.lastYearTotal,
          tertiaryValue: salesData.year2024Total.toLocaleString("da-DK"),
          tertiaryLabel: "Full year 2024",
          variance: yearVariance, 
          varianceLabel: "vs 2025",
          delay: 150 
        },
      ]
    : [];

  const handleSignOut = async () => {
    await signOut();
    navigate("/auth");
  };

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-background">
        {/* Background gradient */}
        <div className="fixed inset-0 bg-gradient-to-br from-primary/5 via-background to-background pointer-events-none" />
        
        <div className="relative z-10 mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
          {/* Header */}
          <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10">
                <Building2 className="h-5 w-5 text-primary" />
              </div>
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-foreground">
                  {isAdmin ? "THE GROUP" : "MY LOCATIONS"}
                </h1>
                <p className="text-sm text-muted-foreground">
                  {headerLabel}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Admin Panel Button (Super Admin Only) */}
              {isSuperAdmin && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => navigate("/admin")}
                  className="gap-1.5"
                >
                  <Shield className="h-4 w-4" />
                  Admin
                </Button>
              )}

              {/* Create User Button (Super Admin Only) */}
              {isSuperAdmin && <CreateUserDialog />}

              {/* Sync Button */}
              <Button
                size="sm"
                onClick={handleSync}
                disabled={isSyncing}
                className="bg-primary text-primary-foreground hover:bg-primary/90 font-semibold shadow-md gap-1.5"
              >
                <RefreshCw className={cn("h-4 w-4", isSyncing && "animate-spin")} />
                {isSyncing ? "Syncing..." : "Sync Data"}
              </Button>

              {/* Date Picker */}
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    className={cn(
                      "justify-start text-left font-normal gap-1.5",
                      !selectedDate && "text-muted-foreground"
                    )}
                  >
                    <CalendarIcon className="h-4 w-4" />
                    <span className="hidden sm:inline">{selectedDate ? format(selectedDate, "PPP") : "Pick a date"}</span>
                    <span className="sm:hidden">{selectedDate ? format(selectedDate, "MMM d") : "Date"}</span>
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="end">
                  <Calendar
                    mode="single"
                    selected={selectedDate}
                    onSelect={(date) => date && setSelectedDate(date)}
                    initialFocus
                  />
                </PopoverContent>
              </Popover>

              {/* Weather */}
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate("/weather")}
                className="gap-1.5"
              >
                <Cloud className="h-4 w-4" />
                Weather
              </Button>

              {/* Back to Individual View */}
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate("/")}
              >
                Individual
              </Button>

              {/* Sign Out */}
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-muted-foreground hover:text-foreground"
                onClick={handleSignOut}
              >
                <LogOut className="h-4 w-4" />
              </Button>
            </div>
          </header>

          {/* Main Content */}
          <div className="mt-8 space-y-8">
            {/* Sales Overview */}
            {showCard("show_sales_overview") && (
            <ErrorBoundary>
              <div>
                <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                  Group Sales Overview
                </h2>
                {salesLoading ? (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {[...Array(4)].map((_, i) => (
                      <CardSpinner key={i} className="h-32" message="Loading sales..." />
                    ))}
                  </div>
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {salesMetrics.map((metric) => (
                      <MetricCard
                        key={metric.title}
                        title={metric.title}
                        value={metric.value}
                        currentNumeric={metric.currentNumeric}
                        lastYearValue={metric.lastYearValue}
                        lastYearLabel={metric.lastYearLabel}
                        lastYearNumeric={metric.lastYearNumeric}
                        tertiaryValue={metric.tertiaryValue}
                        tertiaryLabel={metric.tertiaryLabel}
                        variance={metric.variance}
                        varianceLabel={metric.varianceLabel}
                        delay={metric.delay}
                      />
                    ))}
                  </div>
                )}
              </div>
            </ErrorBoundary>
            )}

            {/* Group Sales Comparison Chart */}
            {showCard("show_sales_chart") && (
            <ErrorBoundary>
              <SalesChart monthlyData={groupMonthlyData} isLoading={groupMonthlyLoading} />
            </ErrorBoundary>
            )}

            {/* Profit / Loss Cards */}
            {showCard("show_profit_loss") && (
            <ErrorBoundary>
              <div>
                <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                  Profit / Loss (excl. VAT)
                </h2>
                {profitLoading ? (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {[...Array(4)].map((_, i) => (
                      <CardSpinner key={i} className="h-48" message="Calculating..." />
                    ))}
                  </div>
                ) : profitData ? (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {profitData.map((metric, index) => (
                      <ProfitLossCard
                        key={metric.label}
                        metric={metric}
                        delay={index * 50}
                      />
                    ))}
                  </div>
                ) : null}
              </div>
            </ErrorBoundary>
            )}

            {/* Location Breakdown */}
            <ErrorBoundary>
              <div>
                <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                  Sales by Location
                </h2>
                {breakdownLoading || salesLoading ? (
                  <CardSpinner className="h-64" message="Loading breakdown..." />
                ) : breakdown && salesData ? (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {Object.entries(breakdown).map(([location, data]) => (
                      <LocationBreakdownCard
                        key={location}
                        locationName={LOCATION_NAMES[location] || location}
                        data={data}
                        totals={{
                          today: salesData.today,
                          week: salesData.week,
                          month: salesData.month,
                          year: salesData.year,
                        }}
                      />
                    ))}
                  </div>
                ) : null}
              </div>
            </ErrorBoundary>

            {/* Break-Even KPI */}
            {showCard("show_break_even") && (
            <ErrorBoundary>
              <div>
                <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                  Break-Even Analysis
                </h2>
                <BreakEvenCard 
                  currentRevenue={salesData?.month || 0} 
                  fixedCosts={laborTotals?.month || 0}
                  laborCosts={laborTotals?.month || 0}
                  locationBreakdown={locationBreakdownForBreakEven}
                />
              </div>
            </ErrorBoundary>
            )}

            {/* Labor & Schedule Section */}
            <div className="grid gap-6 lg:grid-cols-2">
              {/* Group Labor Costs */}
              {showCard("show_labor_analytics") && (
              <ErrorBoundary>
                <div>
                  <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                    Group Labor Costs
                  </h2>
                  {laborLoading ? (
                    <CardSpinner className="h-64" message="Loading labor costs..." />
                  ) : (
                    <LaborCostCard metrics={laborMetrics || []} />
                  )}
                </div>
              </ErrorBoundary>
              )}

              {/* Group Schedule */}
              {showCard("show_schedule") && (
              <ErrorBoundary>
                <div>
                  <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                    Today's Staff
                  </h2>
                  {scheduleLoading ? (
                    <CardSpinner className="h-64" message="Loading schedule..." />
                  ) : (
                    <GroupScheduleCard entries={scheduleEntries || []} currentTime={currentTime} />
                  )}
                </div>
              </ErrorBoundary>
              )}
            </div>

            {/* Labor Breakdown by Location */}
            <ErrorBoundary>
              <div>
                <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                  Labor Costs by Location
                </h2>
                {laborBreakdownLoading || breakdownLoading ? (
                  <CardSpinner className="h-32" message="Loading labor breakdown..." />
                ) : laborBreakdown && breakdown ? (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {Object.entries(laborBreakdown).map(([location, laborData]) => {
                      const salesData = breakdown[location] || { today: 0, week: 0, month: 0, year: 0 };
                      return (
                        <LocationLaborCard
                          key={location}
                          locationName={LOCATION_NAMES[location] || location}
                          laborData={laborData}
                          salesData={salesData}
                        />
                      );
                    })}
                  </div>
                ) : null}
              </div>
            </ErrorBoundary>
          </div>

          {/* Footer */}
          <footer className="mt-12 border-t border-border/50 pt-6">
            <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
              <p className="text-sm text-muted-foreground">
                Aggregated data from all locations
              </p>
              <div className="flex items-center gap-2">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-75"></span>
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-success"></span>
                </span>
                <span className="text-sm text-muted-foreground">
                  Live data{lastSynced ? ` · Synced ${format(lastSynced, "HH:mm")}` : ""}
                </span>
              </div>
            </div>
          </footer>
        </div>
      </div>
    </ErrorBoundary>
  );
};

export default Group;
