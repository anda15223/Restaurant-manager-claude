import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { startOfWeek, endOfWeek, startOfMonth, endOfMonth, startOfYear, format } from "date-fns";
import { computeSalesDateRanges } from "./useSalesDateRanges";

export interface SalesData {
  today: number;
  week: number;
  month: number;
  year: number;
  lastYearSameDay: number;
  lastYearSameWeek: number;
  lastYearSameMonth: number;
  lastYearTotal: number;
  year2024SameDay: number;
  year2024SameWeek: number;
  year2024SameMonth: number;
  year2024Total: number;
  ordersToday: number;
  ordersWeek: number;
  ordersMonth: number;
  ordersYear: number;
}

export interface SupplierExpense {
  name: string;
  today: number;
  week: number;
  month: number;
  year: number;
}

export interface LaborMetric {
  label: string;
  cost: string;
  percentage: number;
  target: number;
  revenueWithoutVat: number;
}

export interface ScheduleEntry {
  name: string;
  role: string;
  startTime: string;
  endTime: string;
  isActive: boolean;
}

export interface HourlySales {
  hour: string;
  sales: number;
}

export function useSalesData(selectedDate: Date = new Date(), location: string = "Gaia Aarhus") {
  return useQuery({
    queryKey: ["sales", format(selectedDate, "yyyy-MM-dd"), location],
    queryFn: async (): Promise<SalesData> => {
      const r = computeSalesDateRanges(selectedDate);

      const { data, error } = await supabase.rpc("get_sales_summary", {
        _locations: [location],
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

export function useHourlySales(selectedDate: Date = new Date(), location: string = "Gaia Aarhus") {
  const dateStr = format(selectedDate, "yyyy-MM-dd");

  return useQuery({
    queryKey: ["hourly-sales", dateStr, location],
    queryFn: async (): Promise<HourlySales[]> => {
      const { data, error } = await supabase
        .from("sales")
        .select("hour, amount")
        .eq("date", dateStr)
        .eq("location", location)
        .order("hour");

      if (error) throw error;

      // Create full hourly breakdown from 10:00 to 21:00
      const hours = Array.from({ length: 12 }, (_, i) => ({
        hour: `${(i + 10).toString().padStart(2, "0")}:00`,
        sales: 0,
      }));

      data?.forEach((sale) => {
        if (sale.hour !== null && sale.hour >= 10 && sale.hour <= 21) {
          const index = sale.hour - 10;
          if (index >= 0 && index < hours.length) {
            hours[index].sales = Number(sale.amount);
          }
        }
      });

      return hours;
    },
    refetchInterval: 30000,
    staleTime: 60000,
    gcTime: 1000 * 60 * 30,
    retry: 3,
    retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30000),
    refetchOnWindowFocus: false,
  });
}

export function useSupplierExpenses(selectedDate: Date = new Date(), location: string = "Gaia Aarhus") {
  const weekStart = startOfWeek(selectedDate, { weekStartsOn: 1 });
  const weekEnd = endOfWeek(selectedDate, { weekStartsOn: 1 });
  const monthStart = startOfMonth(selectedDate);
  const monthEnd = endOfMonth(selectedDate);
  const yearStart = startOfYear(selectedDate);
  const selectedDateStr = format(selectedDate, "yyyy-MM-dd");

  return useQuery({
    queryKey: ["supplier-expenses", selectedDateStr, location],
    queryFn: async (): Promise<SupplierExpense[]> => {
      // Note: supplier_expenses doesn't have location filter yet
      // TODO: Add location column to supplier_expenses table if needed
      const { data, error } = await supabase
        .from("supplier_expenses")
        .select(`
          amount,
          date,
          suppliers (name)
        `);

      if (error) throw error;

      // Group by supplier
      const supplierMap = new Map<string, SupplierExpense>();

      data?.forEach((expense) => {
        const supplierName = (expense.suppliers as any)?.name || "Unknown";
        const expenseDate = new Date(expense.date);
        const amount = Number(expense.amount);

        if (!supplierMap.has(supplierName)) {
          supplierMap.set(supplierName, {
            name: supplierName,
            today: 0,
            week: 0,
            month: 0,
            year: 0,
          });
        }

        const supplier = supplierMap.get(supplierName)!;
        if (expense.date === selectedDateStr) supplier.today += amount;
        if (expenseDate >= weekStart && expenseDate <= weekEnd) supplier.week += amount;
        if (expenseDate >= monthStart && expenseDate <= monthEnd) supplier.month += amount;
        if (expenseDate >= yearStart && expenseDate <= selectedDate) supplier.year += amount;
      });

      return Array.from(supplierMap.values());
    },
    refetchInterval: 30000,
    staleTime: 60000,
    gcTime: 1000 * 60 * 30,
    retry: 3,
    retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30000),
    refetchOnWindowFocus: false,
  });
}

export function useLaborCosts(salesData: SalesData | undefined, selectedDate: Date = new Date(), location: string = "Gaia Aarhus") {
  // Use string comparisons for dates to avoid timezone issues
  const selectedDateStr = format(selectedDate, "yyyy-MM-dd");
  const weekStartStr = format(startOfWeek(selectedDate, { weekStartsOn: 1 }), "yyyy-MM-dd");
  const weekEndStr = format(endOfWeek(selectedDate, { weekStartsOn: 1 }), "yyyy-MM-dd");
  const monthStartStr = format(startOfMonth(selectedDate), "yyyy-MM-dd");
  const monthEndStr = format(endOfMonth(selectedDate), "yyyy-MM-dd");
  const yearStartStr = format(startOfYear(selectedDate), "yyyy-MM-dd");

  return useQuery({
    queryKey: ["labor-costs", salesData, selectedDateStr, location],
    queryFn: async (): Promise<LaborMetric[]> => {
      const { data, error } = await supabase
        .from("labor_costs")
        .select("date, total_cost")
        .eq("location", location)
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

        // Day: selected date only
        if (laborDateStr === selectedDateStr) laborData.today += cost;
        // Week: Monday to selected date (not full week - only up to date)
        if (laborDateStr >= weekStartStr && laborDateStr <= selectedDateStr) laborData.week += cost;
        // Month: 1st to selected date (not full month - only up to date)
        if (laborDateStr >= monthStartStr && laborDateStr <= selectedDateStr) laborData.month += cost;
        // Year: year-to-date (Jan 1 to selected date)
        if (laborDateStr >= yearStartStr && laborDateStr <= selectedDateStr) laborData.year += cost;
      });

      const sales = salesData || { today: 1, week: 1, month: 1, year: 1 };
      
      // Denmark VAT is 25%, so revenue without VAT = sales / 1.25
      const VAT_DIVISOR = 1.25;
      const revenueWithoutVat = {
        today: sales.today / VAT_DIVISOR,
        week: sales.week / VAT_DIVISOR,
        month: sales.month / VAT_DIVISOR,
        year: sales.year / VAT_DIVISOR,
      };
      
      // Target labor cost percentage for Gaia Aarhus
      const GAIA_LABOR_TARGET = 30;

      return [
        {
          label: "Day",
          cost: laborData.today.toLocaleString("da-DK"),
          percentage: revenueWithoutVat.today > 0 ? (laborData.today / revenueWithoutVat.today) * 100 : 0,
          target: GAIA_LABOR_TARGET,
          revenueWithoutVat: revenueWithoutVat.today,
        },
        {
          label: "Week",
          cost: laborData.week.toLocaleString("da-DK"),
          percentage: revenueWithoutVat.week > 0 ? (laborData.week / revenueWithoutVat.week) * 100 : 0,
          target: GAIA_LABOR_TARGET,
          revenueWithoutVat: revenueWithoutVat.week,
        },
        {
          label: "Month",
          cost: laborData.month.toLocaleString("da-DK"),
          percentage: revenueWithoutVat.month > 0 ? (laborData.month / revenueWithoutVat.month) * 100 : 0,
          target: GAIA_LABOR_TARGET,
          revenueWithoutVat: revenueWithoutVat.month,
        },
        {
          label: "Year",
          cost: laborData.year.toLocaleString("da-DK"),
          percentage: revenueWithoutVat.year > 0 ? (laborData.year / revenueWithoutVat.year) * 100 : 0,
          target: GAIA_LABOR_TARGET,
          revenueWithoutVat: revenueWithoutVat.year,
        },
      ];
    },
    enabled: !!salesData,
    refetchInterval: 30000,
    staleTime: 60000,
    gcTime: 1000 * 60 * 30,
    retry: 3,
    retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30000),
    refetchOnWindowFocus: false,
  });
}

// Raw labor cost totals for break-even calculation (location-specific)
export interface LocationLaborTotals {
  today: number;
  week: number;
  month: number;
  year: number;
}

export function useLocationLaborTotals(selectedDate: Date = new Date(), location: string = "Gaia Aarhus") {
  const selectedDateStr = format(selectedDate, "yyyy-MM-dd");
  const weekStartStr = format(startOfWeek(selectedDate, { weekStartsOn: 1 }), "yyyy-MM-dd");
  const monthStartStr = format(startOfMonth(selectedDate), "yyyy-MM-dd");
  const yearStartStr = format(startOfYear(selectedDate), "yyyy-MM-dd");

  return useQuery({
    queryKey: ["location-labor-totals", selectedDateStr, location],
    queryFn: async (): Promise<LocationLaborTotals> => {
      const { data, error } = await supabase
        .from("labor_costs")
        .select("date, total_cost")
        .eq("location", location)
        .gte("date", yearStartStr)
        .lte("date", selectedDateStr);

      if (error) throw error;

      const laborData: LocationLaborTotals = {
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

export function useSchedule(selectedDate: Date = new Date(), location: string = "Gaia Aarhus") {
  const dateStr = format(selectedDate, "yyyy-MM-dd");

  return useQuery({
    queryKey: ["schedule", dateStr, location],
    queryFn: async (): Promise<ScheduleEntry[]> => {
      // Filter schedules by location
      const { data, error } = await supabase
        .from("schedules")
        .select(`
          start_time,
          end_time,
          is_active,
          location,
          staff (name, role, location)
        `)
        .eq("date", dateStr)
        .eq("location", location)
        .order("start_time");

      if (error) throw error;

      return (
        data?.map((schedule) => ({
          name: (schedule.staff as any)?.name || "Unknown",
          role: (schedule.staff as any)?.role || "Staff",
          startTime: schedule.start_time.slice(0, 5),
          endTime: schedule.end_time.slice(0, 5),
          isActive: schedule.is_active || false,
        })) || []
      );
    },
    refetchInterval: 30000,
    staleTime: 60000,
    gcTime: 1000 * 60 * 30,
    retry: 3,
    retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30000),
    refetchOnWindowFocus: false,
  });
}
