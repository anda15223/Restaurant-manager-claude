import { useState, useMemo } from "react";
import { CalendarDays, TrendingUp, TrendingDown, Target } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { format, startOfMonth, endOfMonth, subYears } from "date-fns";
import { Skeleton } from "@/components/ui/skeleton";

interface MonthComparisonCardProps {
  location: string;
}

const MONTHS = [
  { value: "01", label: "January" },
  { value: "02", label: "February" },
  { value: "03", label: "March" },
  { value: "04", label: "April" },
  { value: "05", label: "May" },
  { value: "06", label: "June" },
  { value: "07", label: "July" },
  { value: "08", label: "August" },
  { value: "09", label: "September" },
  { value: "10", label: "October" },
  { value: "11", label: "November" },
  { value: "12", label: "December" },
];

function useMonthComparison(year: number, month: string, location: string) {
  return useQuery({
    queryKey: ["month-comparison", year, month, location],
    queryFn: async () => {
      // Create date objects for selected month and last year's same month
      const selectedDate = new Date(year, parseInt(month) - 1, 1);
      const lastYearDate = subYears(selectedDate, 1);

      const thisYearStart = format(startOfMonth(selectedDate), "yyyy-MM-dd");
      const thisYearEnd = format(endOfMonth(selectedDate), "yyyy-MM-dd");
      const lastYearStart = format(startOfMonth(lastYearDate), "yyyy-MM-dd");
      const lastYearEnd = format(endOfMonth(lastYearDate), "yyyy-MM-dd");

      // Fetch all sales for the location
      let allSales: { date: string; amount: number; order_count: number | null }[] = [];
      let from = 0;
      const pageSize = 1000;
      let hasMore = true;

      while (hasMore) {
        const { data, error } = await supabase
          .from("sales")
          .select("date, amount, order_count")
          .eq("location", location)
          .range(from, from + pageSize - 1);

        if (error) throw error;

        if (data && data.length > 0) {
          allSales = allSales.concat(data);
          from += pageSize;
          hasMore = data.length === pageSize;
        } else {
          hasMore = false;
        }
      }

      let thisYearTotal = 0;
      let thisYearOrders = 0;
      let lastYearTotal = 0;
      let lastYearOrders = 0;

      allSales.forEach((sale) => {
        const saleDate = sale.date;
        const amount = Number(sale.amount);
        const orders = Number(sale.order_count || 0);

        if (saleDate >= thisYearStart && saleDate <= thisYearEnd) {
          thisYearTotal += amount;
          thisYearOrders += orders;
        }
        if (saleDate >= lastYearStart && saleDate <= lastYearEnd) {
          lastYearTotal += amount;
          lastYearOrders += orders;
        }
      });

      return {
        thisYear: {
          total: thisYearTotal,
          orders: thisYearOrders,
          year: year,
        },
        lastYear: {
          total: lastYearTotal,
          orders: lastYearOrders,
          year: year - 1,
        },
        variance: thisYearTotal - lastYearTotal,
        percentageChange: lastYearTotal > 0 
          ? ((thisYearTotal - lastYearTotal) / lastYearTotal) * 100 
          : 0,
      };
    },
    refetchInterval: 30000,
  });
}

export function MonthComparisonCard({ location }: MonthComparisonCardProps) {
  const currentDate = new Date();
  const currentYear = currentDate.getFullYear();
  const currentMonth = (currentDate.getMonth() + 1).toString().padStart(2, "0");

  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);

  // Generate available years (current year and previous year)
  const availableYears = useMemo(() => {
    return [currentYear, currentYear - 1];
  }, [currentYear]);

  const { data, isLoading } = useMonthComparison(selectedYear, selectedMonth, location);

  const isPositive = data && data.variance > 0;
  const isNegative = data && data.variance < 0;

  // Progress towards last year's target (capped at 150%)
  const progressPercentage = data && data.lastYear.total > 0
    ? Math.min((data.thisYear.total / data.lastYear.total) * 100, 150)
    : 0;

  const getProgressColor = () => {
    if (progressPercentage >= 100) return "bg-success";
    if (progressPercentage >= 80) return "bg-warning";
    if (progressPercentage >= 50) return "bg-orange-500";
    return "bg-destructive";
  };

  const monthLabel = MONTHS.find(m => m.value === selectedMonth)?.label || "";

  return (
    <div className="rounded-xl border border-border/50 bg-card p-6">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <CalendarDays className="h-5 w-5 text-primary" />
          <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
            Month Comparison
          </h3>
        </div>
        
        <div className="flex items-center gap-2">
          <Select value={selectedMonth} onValueChange={setSelectedMonth}>
            <SelectTrigger className="w-[130px] h-8 text-sm">
              <SelectValue placeholder="Month" />
            </SelectTrigger>
            <SelectContent>
              {MONTHS.map((month) => (
                <SelectItem key={month.value} value={month.value}>
                  {month.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          
          <Select value={selectedYear.toString()} onValueChange={(v) => setSelectedYear(parseInt(v))}>
            <SelectTrigger className="w-[90px] h-8 text-sm">
              <SelectValue placeholder="Year" />
            </SelectTrigger>
            <SelectContent>
              {availableYears.map((year) => (
                <SelectItem key={year} value={year.toString()}>
                  {year}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      ) : data ? (
        <div className="space-y-6">
          {/* Comparison header */}
          <div className="text-center">
            <p className="text-sm text-muted-foreground mb-1">
              {monthLabel} {selectedYear} vs {monthLabel} {selectedYear - 1}
            </p>
            <div className={cn(
              "inline-flex items-center gap-2 rounded-full px-4 py-2 text-lg font-bold",
              isPositive && "bg-success/15 text-success",
              isNegative && "bg-destructive/15 text-destructive",
              !isPositive && !isNegative && "bg-muted text-muted-foreground"
            )}>
              {isPositive && <TrendingUp className="h-5 w-5" />}
              {isNegative && <TrendingDown className="h-5 w-5" />}
              <span>
                {isPositive ? "+" : ""}{data.percentageChange.toFixed(1)}%
              </span>
            </div>
          </div>

          {/* Progress bar */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Target className="h-3 w-3" />
                <span>vs {selectedYear - 1} Target</span>
              </div>
              <span className={cn(
                "text-xs font-semibold",
                progressPercentage >= 100 ? "text-success" : 
                progressPercentage >= 80 ? "text-warning" : 
                progressPercentage >= 50 ? "text-orange-500" : "text-destructive"
              )}>
                {progressPercentage.toFixed(0)}%
              </span>
            </div>
            <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-muted/50">
              <div 
                className="absolute top-0 bottom-0 w-0.5 bg-foreground/30 z-10" 
                style={{ left: `${Math.min(100, (100 / 150) * 100)}%` }}
              />
              <div 
                className={cn(
                  "h-full rounded-full transition-all duration-500 ease-out",
                  getProgressColor()
                )}
                style={{ width: `${(progressPercentage / 150) * 100}%` }}
              />
            </div>
          </div>

          {/* Year comparison cards */}
          <div className="grid grid-cols-2 gap-4">
            {/* This Year */}
            <div className="rounded-lg bg-primary/10 p-4">
              <p className="text-xs font-medium text-muted-foreground mb-1">
                {monthLabel} {data.thisYear.year}
              </p>
              <p className="text-2xl font-bold text-foreground">
                {data.thisYear.total.toLocaleString("da-DK")}
              </p>
              <p className="text-sm text-muted-foreground">DKK</p>
              <p className="text-xs text-muted-foreground mt-2">
                {data.thisYear.orders.toLocaleString("da-DK")} orders
              </p>
            </div>

            {/* Last Year */}
            <div className="rounded-lg bg-muted/50 p-4">
              <p className="text-xs font-medium text-muted-foreground mb-1">
                {monthLabel} {data.lastYear.year}
              </p>
              <p className="text-2xl font-bold text-foreground/70">
                {data.lastYear.total.toLocaleString("da-DK")}
              </p>
              <p className="text-sm text-muted-foreground">DKK</p>
              <p className="text-xs text-muted-foreground mt-2">
                {data.lastYear.orders.toLocaleString("da-DK")} orders
              </p>
            </div>
          </div>

          {/* Variance */}
          <div className="text-center pt-2 border-t border-border/50">
            <p className="text-xs text-muted-foreground mb-1">Difference</p>
            <p className={cn(
              "text-lg font-bold",
              isPositive && "text-success",
              isNegative && "text-destructive",
              !isPositive && !isNegative && "text-muted-foreground"
            )}>
              {isPositive ? "+" : ""}{data.variance.toLocaleString("da-DK")} DKK
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
