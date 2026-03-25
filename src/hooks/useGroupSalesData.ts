import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { startOfWeek, endOfWeek, startOfMonth, endOfMonth, startOfYear, format } from "date-fns";
import { SalesData } from "./useDashboardData";
import { computeSalesDateRanges } from "./useSalesDateRanges";

// All locations constant for admins
export const ALL_LOCATIONS = [
  "Gaia Aarhus",
  "The Fish Bistro",
  "The Fish Project Helsingor",
  "The Fish Project Zoo",
  "The Fish Project Reffen",
];

const emptySalesData: SalesData = {
  today: 0, week: 0, month: 0, year: 0,
  lastYearSameDay: 0, lastYearSameWeek: 0, lastYearSameMonth: 0, lastYearTotal: 0,
  year2024SameDay: 0, year2024SameWeek: 0, year2024SameMonth: 0, year2024Total: 0,
  ordersToday: 0, ordersWeek: 0, ordersMonth: 0, ordersYear: 0,
};

export function useGroupSalesData(selectedDate: Date = new Date(), locations: string[] = ALL_LOCATIONS) {
  return useQuery({
    queryKey: ["group-sales", format(selectedDate, "yyyy-MM-dd"), locations],
    queryFn: async (): Promise<SalesData> => {
      if (locations.length === 0) return emptySalesData;

      const r = computeSalesDateRanges(selectedDate);

      const { data, error } = await supabase.rpc("get_sales_summary", {
        _locations: locations,
        _selected_date: r.selectedDateStr,
        _week_start: r.weekStartStr,
        _week_end: r.weekEndStr,
        _month_start: r.monthStartStr,
        _month_end: r.monthEndStr,
        _year_start: r.yearStartStr,
        _ly_same_day: r.lastYearSameDayStr,
        _ly_week_start: r.lastYearWeekStartStr,
        _ly_week_end: r.lastYearWeekEndStr,
        _ly_month_start: r.lastYearMonthStartStr,
        _ly_month_end: r.lastYearMonthEndStr,
        _ly_year_start: r.lastYearStartStr,
        _ly_year_end: r.lastYearEndStr,
        _2024_same_day: r.year2024SameDayStr,
        _2024_week_start: r.year2024WeekStartStr,
        _2024_week_end: r.year2024WeekEndStr,
        _2024_month_start: r.year2024MonthStartStr,
        _2024_month_end: r.year2024MonthEndStr,
      });

      if (error) throw error;

      const d = data as any;
      return {
        today: Number(d.today),
        week: Number(d.week),
        month: Number(d.month),
        year: Number(d.year),
        lastYearSameDay: Number(d.lastYearSameDay),
        lastYearSameWeek: Number(d.lastYearSameWeek),
        lastYearSameMonth: Number(d.lastYearSameMonth),
        lastYearTotal: Number(d.lastYearTotal),
        year2024SameDay: Number(d.year2024SameDay),
        year2024SameWeek: Number(d.year2024SameWeek),
        year2024SameMonth: Number(d.year2024SameMonth),
        year2024Total: Number(d.year2024Total),
        ordersToday: Number(d.ordersToday),
        ordersWeek: Number(d.ordersWeek),
        ordersMonth: Number(d.ordersMonth),
        ordersYear: Number(d.ordersYear),
      };
    },
    refetchInterval: 30000,
    staleTime: 60000,
    gcTime: 1000 * 60 * 30,
    retry: 3,
    retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30000),
    refetchOnWindowFocus: false,
  });
}

// Hook to get breakdown by location
export function useGroupSalesBreakdown(selectedDate: Date = new Date(), locations: string[] = ALL_LOCATIONS) {
  return useQuery({
    queryKey: ["group-sales-breakdown", format(selectedDate, "yyyy-MM-dd"), locations],
    queryFn: async () => {
      if (locations.length === 0) return {};

      const selectedDateStr = format(selectedDate, "yyyy-MM-dd");
      const weekStartStr = format(startOfWeek(selectedDate, { weekStartsOn: 1 }), "yyyy-MM-dd");
      const weekEndStr = format(endOfWeek(selectedDate, { weekStartsOn: 1 }), "yyyy-MM-dd");
      const monthStartStr = format(startOfMonth(selectedDate), "yyyy-MM-dd");
      const monthEndStr = format(endOfMonth(selectedDate), "yyyy-MM-dd");
      const yearStartStr = format(startOfYear(selectedDate), "yyyy-MM-dd");

      const { data, error } = await supabase.rpc("get_sales_breakdown", {
        _locations: locations,
        _selected_date: selectedDateStr,
        _week_start: weekStartStr,
        _week_end: weekEndStr,
        _month_start: monthStartStr,
        _month_end: monthEndStr,
        _year_start: yearStartStr,
      });

      if (error) throw error;

      // Ensure all requested locations are present in results
      const result: Record<string, { today: number; week: number; month: number; year: number }> = {};
      locations.forEach(loc => {
        const locData = (data as any)?.[loc];
        result[loc] = {
          today: Number(locData?.today ?? 0),
          week: Number(locData?.week ?? 0),
          month: Number(locData?.month ?? 0),
          year: Number(locData?.year ?? 0),
        };
      });

      return result;
    },
    refetchInterval: 30000,
    staleTime: 60000,
    gcTime: 1000 * 60 * 30,
    retry: 3,
    refetchOnWindowFocus: false,
  });
}
