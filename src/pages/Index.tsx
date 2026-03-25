import { useState, useEffect, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { DashboardHeader } from "@/components/dashboard/DashboardHeader";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { LaborCostCard } from "@/components/dashboard/LaborCostCard";
import { ScheduleCard } from "@/components/dashboard/ScheduleCard";
import { SalesChart } from "@/components/dashboard/SalesChart";
import { QuickStats } from "@/components/dashboard/QuickStats";
import { COGSCard } from "@/components/dashboard/COGSCard";
import { BreakEvenCard } from "@/components/dashboard/BreakEvenCard";
import { ProfitLossCard } from "@/components/dashboard/ProfitLossCard";

import { ErrorBoundary } from "@/components/ErrorBoundary";
import { TodayWeatherBar } from "@/components/dashboard/TodayWeatherBar";
import { Separator } from "@/components/ui/separator";
import { DataErrorFallback } from "@/components/dashboard/DataErrorFallback";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "sonner";

import { CardSpinner } from "@/components/ui/spinner";
import {
  useSalesData,
  useSupplierExpenses,
  useLaborCosts,
  useSchedule,
  useLocationLaborTotals,
} from "@/hooks/useDashboardData";
import { useMonthlySalesComparison } from "@/hooks/useMonthlySalesComparison";
import { useLocationProfitData } from "@/hooks/useLocationProfitData";
import { useMyCardSettings } from "@/hooks/useDashboardCardSettings";

import { usePosSync } from "@/hooks/usePosSync";
import { usePlandaySync } from "@/hooks/usePlandaySync";
import { useMyLocations, useIsAdmin } from "@/hooks/useUserLocations";
import { format, isToday, startOfDay } from "date-fns";
import { Loader2, LogOut } from "lucide-react";

// Re-export for backwards compatibility
export { LOCATIONS } from "@/hooks/useLocations";
import { useLocations } from "@/hooks/useLocations";

// Helper to get fresh "today" date
const getFreshToday = () => startOfDay(new Date());

const Index = () => {
  const [selectedDate, setSelectedDate] = useState<Date>(getFreshToday);
  const { signOut } = useAuth();
  
  // Ensure date resets to today on mount/reload (handles cached state scenarios)
  useEffect(() => {
    setSelectedDate(getFreshToday());
  }, []);

  // Get user's allowed locations
  const { data: myLocations, isLoading: locationsLoading } = useMyLocations();
  const { data: isAdmin, isLoading: adminLoading } = useIsAdmin();
  const { data: cardSettings } = useMyCardSettings();
  const { data: allLocations = [] } = useLocations();

  // Admins see all cards; non-admins respect their settings
  const showCard = (key: keyof typeof cardSettings) => {
    if (isAdmin) return true;
    return cardSettings?.[key] ?? true;
  };

  // Filter locations based on user access (admins see all)
  const availableLocations = useMemo(() => {
    if (isAdmin) return allLocations;
    if (!myLocations || myLocations.length === 0) return [];
    return allLocations.filter((loc) => myLocations.includes(loc.id));
  }, [myLocations, isAdmin, allLocations]);

  const [searchParams, setSearchParams] = useSearchParams();
  const locationFromUrl = searchParams.get("location") || "";

  const [selectedLocation, setSelectedLocationState] = useState<string>(locationFromUrl);

  // Sync URL → state on mount/URL change
  useEffect(() => {
    if (locationFromUrl && locationFromUrl !== selectedLocation) {
      setSelectedLocationState(locationFromUrl);
    }
  }, [locationFromUrl]);

  // Wrapper that also updates URL
  const setSelectedLocation = (loc: string) => {
    setSelectedLocationState(loc);
    setSearchParams({ location: loc }, { replace: true });
  };

  // Set initial location when available locations load
  useEffect(() => {
    if (availableLocations.length > 0 && !selectedLocation) {
      setSelectedLocation(availableLocations[0].id);
    } else if (availableLocations.length > 0 && !availableLocations.find(l => l.id === selectedLocation)) {
      setSelectedLocation(availableLocations[0].id);
    }
  }, [availableLocations, selectedLocation]);
  
  // Auto-sync POS data every 60 seconds
  usePosSync(60000);
  
  // Auto-sync Planday data every 5 minutes
  usePlandaySync(300000);

  const currentTime = new Date().toLocaleTimeString("en-DK", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  // Pass selected date and location to all data hooks
  const { data: salesData, isLoading: salesLoading, isError: salesError, isFetching: salesFetching } = useSalesData(selectedDate, selectedLocation);
  const { data: supplierExpenses, isLoading: expensesLoading, isError: expensesError } = useSupplierExpenses(selectedDate, selectedLocation);
  const { data: laborMetrics, isLoading: laborLoading, isError: laborError } = useLaborCosts(salesData, selectedDate, selectedLocation);
  const { data: scheduleEntries, isLoading: scheduleLoading, isError: scheduleError } = useSchedule(selectedDate, selectedLocation);
  const { data: monthlyData, isLoading: monthlyLoading, isError: monthlyError } = useMonthlySalesComparison(selectedLocation);
  const { data: laborTotals, isLoading: laborTotalsLoading } = useLocationLaborTotals(selectedDate, selectedLocation);
  const { data: profitData, isLoading: profitLoading } = useLocationProfitData(selectedDate, selectedLocation);

  // Show loading state while checking locations
  if (locationsLoading || adminLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="fixed inset-0 bg-gradient-to-br from-primary/5 via-background to-background pointer-events-none" />
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  // Show message if user has no locations assigned
  if (!isAdmin && availableLocations.length === 0) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="fixed inset-0 bg-gradient-to-br from-primary/5 via-background to-background pointer-events-none" />
        <div className="relative z-10 text-center space-y-6 p-8">
          <h2 className="text-xl font-semibold text-foreground">No Locations Assigned</h2>
          <p className="text-muted-foreground max-w-md">
            You don't have access to any locations yet. Please contact an administrator to get access.
          </p>
          <Button
            variant="outline"
            onClick={() => {
              signOut();
              toast.success("Signed out");
            }}
            className="gap-2"
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </Button>
        </div>
      </div>
    );
  }

  // Check if current location is Storage (no POS/Planday data)
  const isStorageLocation = selectedLocation === "Storage Søborg" || selectedLocation === "Storage Aarhus";

  // Show error indicator if any data fetch failed but we have stale data
  const hasAnyError = salesError || expensesError || laborError || scheduleError || monthlyError;
  const hasStaleData = !isStorageLocation && hasAnyError && (salesData || supplierExpenses || laborMetrics || scheduleEntries || monthlyData);

  const todayVariance = salesData ? salesData.today - salesData.lastYearSameDay : 0;
  const weekVariance = salesData ? salesData.week - salesData.lastYearSameWeek : 0;
  const monthVariance = salesData ? salesData.month - salesData.lastYearSameMonth : 0;
  const yearVariance = salesData ? salesData.year - salesData.lastYearTotal : 0;

  // Adjust labels based on whether viewing today or historical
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

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-background overflow-x-hidden">
        {/* Background gradient */}
        <div className="fixed inset-0 bg-gradient-to-br from-primary/5 via-background to-background pointer-events-none" />
        
        <div className="relative z-10 mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
          {/* Header with date picker and location selector */}
          <DashboardHeader 
            location={selectedLocation}
            locations={availableLocations}
            onLocationChange={setSelectedLocation}
            selectedDate={selectedDate}
            onDateChange={setSelectedDate}
          />

          {/* Today's Weather */}
          <div className="mt-4">
            <Separator className="mb-3" />
            <TodayWeatherBar selectedLocation={selectedLocation} selectedDate={selectedDate} />
          </div>
          
          {/* Error indicator for stale data */}
          {hasStaleData && (
            <div className="mt-4">
              <DataErrorFallback message="Connection issue - showing last available data" />
            </div>
          )}

          {/* Quick Stats - hidden for Storage */}
          {!isStorageLocation && showCard("show_quick_stats") && (
            <section className="mt-8">
              <ErrorBoundary>
                <QuickStats salesData={salesData} scheduleEntries={scheduleEntries} location={selectedLocation} selectedDate={selectedDate} />
              </ErrorBoundary>
            </section>
          )}

          {/* Main Grid */}
          <div className="mt-8 grid gap-6 lg:grid-cols-3">
            {/* Sales Section - Takes 2 columns */}
            <div className="space-y-6 lg:col-span-2 min-w-0">
              {!isStorageLocation && showCard("show_sales_overview") && (
              <ErrorBoundary>
                <div>
                  <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                    Sales Overview
                  </h2>
                  {salesLoading ? (
                    <div className="grid gap-4 sm:grid-cols-2">
                      {[...Array(4)].map((_, i) => (
                        <CardSpinner key={i} className="h-32" message="Loading sales..." />
                      ))}
                    </div>
                  ) : (
                    <div className="grid gap-4 sm:grid-cols-2">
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

              {/* Sales Chart */}
              {!isStorageLocation && showCard("show_sales_chart") && (
              <ErrorBoundary>
                <SalesChart monthlyData={monthlyData} isLoading={monthlyLoading} />
              </ErrorBoundary>
              )}

              {/* COGS Section */}
              {showCard("show_cogs") && (
              <ErrorBoundary>
                <div>
                  <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                    Cost of Goods Sold
                  </h2>
                  {expensesLoading || salesLoading ? (
                    <CardSpinner className="h-64" message="Loading COGS..." />
                  ) : (
                    <COGSCard 
                      suppliers={supplierExpenses || []} 
                      salesData={salesData || { today: 0, week: 0, month: 0, year: 0 }} 
                    />
                  )}
                </div>
              </ErrorBoundary>
              )}

              {/* Profit / Loss Cards */}
              {!isStorageLocation && showCard("show_profit_loss") && (
                <ErrorBoundary>
                  <div>
                    <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                      Profit / Loss (excl. VAT)
                    </h2>
                    {profitLoading ? (
                      <div className="grid gap-4 sm:grid-cols-2">
                        {[...Array(4)].map((_, i) => (
                          <CardSpinner key={i} className="h-48" message="Calculating..." />
                        ))}
                      </div>
                    ) : profitData ? (
                      <div className="grid gap-4 sm:grid-cols-2">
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

            </div>

            {/* Right Column - Labor & Schedule */}
            <div className="space-y-6 min-w-0">
              {!isStorageLocation && showCard("show_labor_analytics") && (
              <ErrorBoundary>
                <div>
                  <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                    Labor Analytics
                  </h2>
                  {laborLoading ? (
                    <CardSpinner className="h-64" message="Loading labor..." />
                  ) : (
                    <LaborCostCard metrics={laborMetrics || []} />
                  )}
                </div>
              </ErrorBoundary>
              )}

              {!isStorageLocation && showCard("show_schedule") && (
              <ErrorBoundary>
                {scheduleLoading ? (
                  <CardSpinner className="h-72" message="Loading schedule..." />
                ) : (
                  <ScheduleCard entries={scheduleEntries || []} currentTime={currentTime} />
                )}
              </ErrorBoundary>
              )}

              {/* Break-Even Analysis */}
              {!isStorageLocation && showCard("show_break_even") && (
              <ErrorBoundary>
                <div>
                  <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                    Break-Even Analysis
                  </h2>
                  {laborTotalsLoading || salesLoading ? (
                    <CardSpinner className="h-64" message="Loading break-even..." />
                  ) : (
                    <BreakEvenCard
                      currentRevenue={salesData?.month || 0}
                      fixedCosts={laborTotals?.month || 0}
                      laborCosts={laborTotals?.month || 0}
                      location={selectedLocation}
                    />
                  )}
                </div>
              </ErrorBoundary>
              )}
            </div>
          </div>

          {/* Footer */}
          <footer className="mt-12 border-t border-border/50 pt-6">
            <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
              <p className="text-sm text-muted-foreground">
                Last synced: just now
              </p>
              <div className="flex items-center gap-2">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-75"></span>
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-success"></span>
                </span>
                <span className="text-sm text-muted-foreground">Live data</span>
              </div>
            </div>
          </footer>
        </div>
      </div>
    </ErrorBoundary>
  );
};

export default Index;
