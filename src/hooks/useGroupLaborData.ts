import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { startOfWeek, startOfMonth, startOfYear, format } from "date-fns";
import { SalesData, LaborMetric, ScheduleEntry } from "./useDashboardData";
import { ALL_LOCATIONS } from "./useGroupSalesData";

const LOCATION_NAMES: Record<string, string> = {
  "Gaia Aarhus": "Gaia",
  "The Fish Bistro": "Bistro",
  "The Fish Project Helsingor": "Helsingør",
  "The Fish Project Zoo": "Zoo",
};

// Raw labor cost totals for break-even calculation
export interface LaborCostTotals {
  today: number;
  week: number;
  month: number;
  year: number;
}

export function useGroupLaborTotals(selectedDate: Date = new Date(), locations: string[] = ALL_LOCATIONS) {
  const selectedDateStr = format(selectedDate, "yyyy-MM-dd");
  const weekStartStr = format(startOfWeek(selectedDate, { weekStartsOn: 1 }), "yyyy-MM-dd");
  const monthStartStr = format(startOfMonth(selectedDate), "yyyy-MM-dd");
  const yearStartStr = format(startOfYear(selectedDate), "yyyy-MM-dd");

  return useQuery({
    queryKey: ["group-labor-totals", selectedDateStr, locations],
    queryFn: async (): Promise<LaborCostTotals> => {
      if (locations.length === 0) {
        return { today: 0, week: 0, month: 0, year: 0 };
      }
      
      const { data, error } = await supabase
        .from("labor_costs")
        .select("date, total_cost, location")
        .in("location", locations)
        .gte("date", yearStartStr)
        .lte("date", selectedDateStr);

      if (error) throw error;

      const laborData: LaborCostTotals = {
        today: 0,
        week: 0,
        month: 0,
        year: 0,
      };

      data?.forEach((labor) => {
        const laborDateStr = labor.date;
        const cost = Number(labor.total_cost);

        if (laborDateStr === selectedDateStr) laborData.today += cost;
        if (laborDateStr >= weekStartStr && laborDateStr <= selectedDateStr) laborData.week += cost;
        if (laborDateStr >= monthStartStr && laborDateStr <= selectedDateStr) laborData.month += cost;
        if (laborDateStr >= yearStartStr && laborDateStr <= selectedDateStr) laborData.year += cost;
      });

      return laborData;
    },
    refetchInterval: 30000,
    staleTime: 60000,
    gcTime: 1000 * 60 * 30,
    retry: 3,
    refetchOnWindowFocus: false,
  });
}

export function useGroupLaborCosts(salesData: SalesData | undefined, selectedDate: Date = new Date(), locations: string[] = ALL_LOCATIONS) {
  const selectedDateStr = format(selectedDate, "yyyy-MM-dd");
  const weekStartStr = format(startOfWeek(selectedDate, { weekStartsOn: 1 }), "yyyy-MM-dd");
  const monthStartStr = format(startOfMonth(selectedDate), "yyyy-MM-dd");
  const yearStartStr = format(startOfYear(selectedDate), "yyyy-MM-dd");

  return useQuery({
    queryKey: ["group-labor-costs", salesData, selectedDateStr, locations],
    queryFn: async (): Promise<LaborMetric[]> => {
      if (locations.length === 0) return [];
      
      // Fetch labor costs with date range filter to avoid hitting row limits
      const { data, error } = await supabase
        .from("labor_costs")
        .select("date, total_cost, location")
        .in("location", locations)
        .gte("date", yearStartStr)
        .lte("date", selectedDateStr);

      if (error) throw error;

      const laborData = {
        today: 0,
        week: 0,
        month: 0,
        year: 0,
      };

      data?.forEach((labor) => {
        const laborDateStr = labor.date;
        const cost = Number(labor.total_cost);

        if (laborDateStr === selectedDateStr) laborData.today += cost;
        if (laborDateStr >= weekStartStr && laborDateStr <= selectedDateStr) laborData.week += cost;
        if (laborDateStr >= monthStartStr && laborDateStr <= selectedDateStr) laborData.month += cost;
        if (laborDateStr >= yearStartStr && laborDateStr <= selectedDateStr) laborData.year += cost;
      });

      const sales = salesData || { today: 1, week: 1, month: 1, year: 1 };
      
      // Denmark VAT is 25%
      const VAT_DIVISOR = 1.25;
      const revenueWithoutVat = {
        today: sales.today / VAT_DIVISOR,
        week: sales.week / VAT_DIVISOR,
        month: sales.month / VAT_DIVISOR,
        year: sales.year / VAT_DIVISOR,
      };
      
      // Average target for group
      const GROUP_LABOR_TARGET = 30;

      return [
        {
          label: "Day",
          cost: laborData.today.toLocaleString("da-DK"),
          percentage: revenueWithoutVat.today > 0 ? (laborData.today / revenueWithoutVat.today) * 100 : 0,
          target: GROUP_LABOR_TARGET,
          revenueWithoutVat: revenueWithoutVat.today,
        },
        {
          label: "Week",
          cost: laborData.week.toLocaleString("da-DK"),
          percentage: revenueWithoutVat.week > 0 ? (laborData.week / revenueWithoutVat.week) * 100 : 0,
          target: GROUP_LABOR_TARGET,
          revenueWithoutVat: revenueWithoutVat.week,
        },
        {
          label: "Month",
          cost: laborData.month.toLocaleString("da-DK"),
          percentage: revenueWithoutVat.month > 0 ? (laborData.month / revenueWithoutVat.month) * 100 : 0,
          target: GROUP_LABOR_TARGET,
          revenueWithoutVat: revenueWithoutVat.month,
        },
        {
          label: "Year",
          cost: laborData.year.toLocaleString("da-DK"),
          percentage: revenueWithoutVat.year > 0 ? (laborData.year / revenueWithoutVat.year) * 100 : 0,
          target: GROUP_LABOR_TARGET,
          revenueWithoutVat: revenueWithoutVat.year,
        },
      ];
    },
    enabled: !!salesData,
    refetchInterval: 30000,
    staleTime: 60000,
    gcTime: 1000 * 60 * 30,
    retry: 3,
    refetchOnWindowFocus: false,
  });
}

// Labor breakdown by location
export function useGroupLaborBreakdown(selectedDate: Date = new Date(), locations: string[] = ALL_LOCATIONS) {
  const selectedDateStr = format(selectedDate, "yyyy-MM-dd");
  const weekStartStr = format(startOfWeek(selectedDate, { weekStartsOn: 1 }), "yyyy-MM-dd");
  const monthStartStr = format(startOfMonth(selectedDate), "yyyy-MM-dd");
  const yearStartStr = format(startOfYear(selectedDate), "yyyy-MM-dd");

  return useQuery({
    queryKey: ["group-labor-breakdown", selectedDateStr, locations],
    queryFn: async () => {
      if (locations.length === 0) return {};
      
      // Fetch labor costs with date range filter to avoid hitting row limits
      const { data, error } = await supabase
        .from("labor_costs")
        .select("date, total_cost, location")
        .in("location", locations)
        .gte("date", yearStartStr)
        .lte("date", selectedDateStr);

      if (error) throw error;

      const breakdown: Record<string, { today: number; week: number; month: number; year: number }> = {};
      
      locations.forEach(loc => {
        breakdown[loc] = { today: 0, week: 0, month: 0, year: 0 };
      });

      data?.forEach((labor) => {
        const laborDateStr = labor.date;
        const cost = Number(labor.total_cost);
        const location = labor.location;

        if (!breakdown[location]) return;

        if (laborDateStr === selectedDateStr) breakdown[location].today += cost;
        if (laborDateStr >= weekStartStr && laborDateStr <= selectedDateStr) breakdown[location].week += cost;
        if (laborDateStr >= monthStartStr && laborDateStr <= selectedDateStr) breakdown[location].month += cost;
        if (laborDateStr >= yearStartStr && laborDateStr <= selectedDateStr) breakdown[location].year += cost;
      });

      return breakdown;
    },
    refetchInterval: 30000,
    staleTime: 60000,
    gcTime: 1000 * 60 * 30,
    retry: 3,
    refetchOnWindowFocus: false,
  });
}

// Combined schedule from all locations
export function useGroupSchedule(selectedDate: Date = new Date(), locations: string[] = ALL_LOCATIONS) {
  const dateStr = format(selectedDate, "yyyy-MM-dd");

  return useQuery({
    queryKey: ["group-schedule", dateStr, locations],
    queryFn: async (): Promise<(ScheduleEntry & { location: string })[]> => {
      if (locations.length === 0) return [];
      const { data, error } = await supabase
        .from("schedules")
        .select(`
          start_time,
          end_time,
          is_active,
          location,
          staff (name, role)
        `)
        .eq("date", dateStr)
        .in("location", locations)
        .order("location")
        .order("start_time");

      if (error) throw error;

      return (
        data?.map((schedule) => ({
          name: (schedule.staff as any)?.name || "Unknown",
          role: (schedule.staff as any)?.role || "Staff",
          startTime: schedule.start_time.slice(0, 5),
          endTime: schedule.end_time.slice(0, 5),
          isActive: schedule.is_active || false,
          location: LOCATION_NAMES[schedule.location || ""] || schedule.location || "Unknown",
        })) || []
      );
    },
    refetchInterval: 30000,
    staleTime: 60000,
    gcTime: 1000 * 60 * 30,
    retry: 3,
    refetchOnWindowFocus: false,
  });
}

// Staff count summary by location
export function useGroupStaffSummary(selectedDate: Date = new Date(), locations: string[] = ALL_LOCATIONS) {
  const dateStr = format(selectedDate, "yyyy-MM-dd");

  return useQuery({
    queryKey: ["group-staff-summary", dateStr, locations],
    queryFn: async () => {
      if (locations.length === 0) return {};
      const { data, error } = await supabase
        .from("schedules")
        .select("location, staff_id")
        .eq("date", dateStr)
        .in("location", locations);

      if (error) throw error;

      const summary: Record<string, number> = {};
      locations.forEach(loc => {
        summary[loc] = 0;
      });

      data?.forEach((schedule) => {
        if (schedule.location && summary[schedule.location] !== undefined) {
          summary[schedule.location]++;
        }
      });

      return summary;
    },
    refetchInterval: 30000,
    staleTime: 60000,
    gcTime: 1000 * 60 * 30,
    retry: 3,
    refetchOnWindowFocus: false,
  });
}
