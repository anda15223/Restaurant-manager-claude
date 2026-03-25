import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface MonthlyComparisonData {
  month: string;
  monthNum: number;
  sales2023: number;
  sales2024: number;
  sales2025: number;
  sales2026: number;
  change2024vs2023: string;
  change2025vs2024: string;
  change2026vs2025: string;
}

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const formatPct = (current: number, previous: number): string => {
  if (previous > 0) {
    const pct = ((current - previous) / previous) * 100;
    return `${pct >= 0 ? "+" : ""}${pct.toFixed(0)}%`;
  } else if (current > 0) {
    return "+∞";
  }
  return "0%";
};

function buildComparisonData(rows: any[]): MonthlyComparisonData[] {
  // Build a map from the RPC results
  const monthMap: Record<number, { sales2023: number; sales2024: number; sales2025: number; sales2026: number }> = {};
  for (let m = 1; m <= 12; m++) {
    monthMap[m] = { sales2023: 0, sales2024: 0, sales2025: 0, sales2026: 0 };
  }
  rows.forEach((row: any) => {
    const m = Number(row.month_num);
    if (m >= 1 && m <= 12) {
      monthMap[m] = {
        sales2023: Number(row.sales_2023),
        sales2024: Number(row.sales_2024),
        sales2025: Number(row.sales_2025),
        sales2026: Number(row.sales_2026),
      };
    }
  });

  const result: MonthlyComparisonData[] = [];
  for (let m = 1; m <= 12; m++) {
    const { sales2023, sales2024, sales2025, sales2026 } = monthMap[m];
    result.push({
      month: MONTH_NAMES[m - 1],
      monthNum: m,
      sales2023,
      sales2024,
      sales2025,
      sales2026,
      change2024vs2023: formatPct(sales2024, sales2023),
      change2025vs2024: formatPct(sales2025, sales2024),
      change2026vs2025: formatPct(sales2026, sales2025),
    });
  }
  return result;
}

export function useMonthlySalesComparison(location: string = "Gaia Aarhus") {
  return useQuery({
    queryKey: ["monthly-sales-comparison", location],
    queryFn: async (): Promise<MonthlyComparisonData[]> => {
      const { data, error } = await supabase.rpc("get_monthly_sales_comparison", {
        _locations: [location],
      });
      if (error) throw error;
      return buildComparisonData(data as any[]);
    },
    refetchInterval: 60000,
    staleTime: 60000,
    gcTime: 1000 * 60 * 30,
    retry: 3,
    retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30000),
    refetchOnWindowFocus: false,
  });
}
