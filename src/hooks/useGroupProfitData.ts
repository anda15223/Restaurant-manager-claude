import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { 
  startOfWeek, endOfWeek, startOfMonth, endOfMonth, startOfYear, 
  format, differenceInCalendarDays 
} from "date-fns";
import { ALL_LOCATIONS } from "./useGroupSalesData";

// Constants
const VAT_DIVISOR = 1.25;
const COGS_RATE = 0.28;
const MANAGEMENT_SALARY_MONTH = 200000;
const OTHER_EXPENSES_MONTH = 100000;

const RENT_RATES: Record<string, number> = {
  "Gaia Aarhus": 0.21,
  "The Fish Bistro": 0.23,
  "The Fish Project Helsingor": 0.16,
  "The Fish Project Zoo": 0.24,
  "The Fish Project Reffen": 0.25,
};

export interface ProfitMetric {
  label: string;
  revenueGross: number;
  revenueNet: number;
  cogs: number;
  rent: number;
  laborCost: number;
  managementCost: number;
  otherCost: number;
  profit: number;
  profitMargin: number;
  daysInPeriod: number;
}

interface ProfitRpcResult {
  sales_by_location: Record<string, { day: number; week: number; month: number; year: number }>;
  labor_by_period: { day: number; week: number; month: number; year: number };
}

export function useGroupProfitData(selectedDate: Date = new Date(), locations: string[] = ALL_LOCATIONS) {
  const selectedDateStr = format(selectedDate, "yyyy-MM-dd");
  const weekStart = startOfWeek(selectedDate, { weekStartsOn: 1 });
  const weekEnd = endOfWeek(selectedDate, { weekStartsOn: 1 });
  const monthStart = startOfMonth(selectedDate);
  const monthEnd = endOfMonth(selectedDate);
  const yearStart = startOfYear(selectedDate);

  const weekStartStr = format(weekStart, "yyyy-MM-dd");
  const weekEndStr = format(weekEnd, "yyyy-MM-dd");
  const monthStartStr = format(monthStart, "yyyy-MM-dd");
  const monthEndStr = format(monthEnd, "yyyy-MM-dd");
  const yearStartStr = format(yearStart, "yyyy-MM-dd");

  return useQuery({
    queryKey: ["group-profit", selectedDateStr, locations],
    queryFn: async (): Promise<ProfitMetric[]> => {
      if (locations.length === 0) return [];

      const { data, error } = await supabase.rpc("get_profit_data", {
        _locations: locations,
        _selected_date: selectedDateStr,
        _week_start: weekStartStr,
        _week_end: weekEndStr,
        _month_start: monthStartStr,
        _month_end: monthEndStr,
        _year_start: yearStartStr,
      });

      if (error) throw error;

      const result = data as unknown as ProfitRpcResult;
      const salesByLocation = result.sales_by_location || {};
      const laborByPeriod = result.labor_by_period || { day: 0, week: 0, month: 0, year: 0 };

      // Calculate elapsed days in each period
      const daysDay = 1;
      const daysWeek = Math.min(
        differenceInCalendarDays(weekEnd, weekStart) + 1,
        differenceInCalendarDays(selectedDate, weekStart) + 1
      );
      const daysMonth = differenceInCalendarDays(selectedDate, monthStart) + 1;
      const daysYear = differenceInCalendarDays(selectedDate, yearStart) + 1;

      const calculateProfit = (
        label: string,
        periodKey: 'day' | 'week' | 'month' | 'year',
        daysInPeriod: number
      ): ProfitMetric => {
        let totalGrossRevenue = 0;
        let totalRent = 0;

        locations.forEach(location => {
          const locSales = salesByLocation[location];
          const grossRevenue = locSales ? Number(locSales[periodKey]) : 0;
          const netRevenue = grossRevenue / VAT_DIVISOR;
          const rentRate = RENT_RATES[location] || 0;

          totalGrossRevenue += grossRevenue;
          totalRent += netRevenue * rentRate;
        });

        const revenueNet = totalGrossRevenue / VAT_DIVISOR;
        const cogs = revenueNet * COGS_RATE;
        const laborCost = Number(laborByPeriod[periodKey]);
        const managementCost = (MANAGEMENT_SALARY_MONTH / 30) * daysInPeriod;
        const otherCost = (OTHER_EXPENSES_MONTH / 30) * daysInPeriod;

        const profit = revenueNet - cogs - totalRent - laborCost - managementCost - otherCost;
        const profitMargin = revenueNet > 0 ? (profit / revenueNet) * 100 : 0;

        return {
          label,
          revenueGross: totalGrossRevenue,
          revenueNet,
          cogs,
          rent: totalRent,
          laborCost,
          managementCost,
          otherCost,
          profit,
          profitMargin,
          daysInPeriod,
        };
      };

      return [
        calculateProfit("Day", "day", daysDay),
        calculateProfit("Week", "week", daysWeek),
        calculateProfit("Month", "month", daysMonth),
        calculateProfit("Year", "year", daysYear),
      ];
    },
    refetchInterval: 30000,
    staleTime: 60000,
    gcTime: 1000 * 60 * 30,
    retry: 3,
    refetchOnWindowFocus: false,
  });
}
