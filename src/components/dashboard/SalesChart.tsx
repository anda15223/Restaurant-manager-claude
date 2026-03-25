import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend, LabelList } from "recharts";
import { CardSpinner } from "@/components/ui/spinner";
import { forwardRef } from "react";
import type { MonthlyComparisonData } from "@/hooks/useMonthlySalesComparison";

interface SalesChartProps {
  monthlyData?: MonthlyComparisonData[];
  isLoading?: boolean;
}

interface TooltipProps {
  active?: boolean;
  payload?: Array<{ value: number; dataKey: string; color: string; name: string }>;
  label?: string;
}

const CustomTooltip = forwardRef<HTMLDivElement, TooltipProps>(
  ({ active, payload, label }, ref) => {
    if (active && payload && payload.length) {
      return (
        <div ref={ref} className="rounded-lg border border-border bg-card px-4 py-3 shadow-lg">
          <p className="text-sm font-medium text-foreground mb-2">{label}</p>
          {payload.map((entry, index) => (
            <div key={index} className="flex items-center justify-between gap-6">
              <div className="flex items-center gap-2">
                <div 
                  className="h-3 w-3 rounded-full" 
                  style={{ backgroundColor: entry.color }}
                />
                <span className="text-xs text-muted-foreground">
                  {entry.name}
                </span>
              </div>
              <span className="text-sm font-semibold text-foreground">
                {entry.value.toLocaleString("da-DK")} DKK
              </span>
            </div>
          ))}
        </div>
      );
    }
    return null;
  }
);

CustomTooltip.displayName = "CustomTooltip";

export function SalesChart({ monthlyData, isLoading = false }: SalesChartProps) {
  if (isLoading || !monthlyData) {
    return (
      <CardSpinner className="h-[360px]" message="Loading chart..." />
    );
  }

  // Calculate YTD totals for 2025 vs 2026 variance display
  const total2025 = monthlyData.reduce((sum, m) => sum + m.sales2025, 0);
  const total2026 = monthlyData.reduce((sum, m) => sum + m.sales2026, 0);
  const variance = total2026 - total2025;
  const percentChange = total2025 > 0 ? (variance / total2025) * 100 : 0;

  return (
    <div className="rounded-xl border border-border/50 bg-card p-4 sm:p-6 transition-all duration-300 hover:border-primary/30 hover:shadow-card-hover overflow-hidden">
      <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h3 className="text-lg font-semibold text-foreground">2023 vs 2024 vs 2025 vs 2026 Monthly Sales</h3>
          <p className="text-sm text-muted-foreground">Year-over-year comparison</p>
        </div>
        <div className="text-right">
          <div className={`text-sm font-bold ${variance >= 0 ? "text-success" : "text-destructive"}`}>
            {variance >= 0 ? "+" : ""}{percentChange.toFixed(1)}% YTD (25→26)
          </div>
          <div className="text-xs text-muted-foreground">
            {variance >= 0 ? "+" : ""}{variance.toLocaleString("da-DK")} DKK
          </div>
        </div>
      </div>

      <div className="h-[300px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={monthlyData} margin={{ top: 25, right: 20, left: -10, bottom: 0 }} barGap={1} barCategoryGap="20%">
            <XAxis
              dataKey="month"
              axisLine={false}
              tickLine={false}
              tick={{ fill: "hsl(215, 20%, 55%)", fontSize: 11 }}
              dy={10}
            />
            <YAxis
              axisLine={false}
              tickLine={false}
              tick={{ fill: "hsl(215, 20%, 55%)", fontSize: 10 }}
              tickFormatter={(value) => value >= 1000 ? `${(value / 1000).toFixed(0)}k` : value.toString()}
            />
            <Tooltip content={<CustomTooltip />} />
            <Legend 
              wrapperStyle={{ paddingTop: "20px" }}
              formatter={(value) => (
                <span className="text-sm font-medium text-foreground">
                  {value}
                </span>
              )}
            />
            <Bar 
              dataKey="sales2023" 
              fill="hsl(215, 25%, 70%)" 
              radius={[3, 3, 0, 0]}
              name="2023"
            />
            <Bar 
              dataKey="sales2024" 
              fill="hsl(210, 70%, 50%)" 
              radius={[3, 3, 0, 0]}
              name="2024"
            />
            <Bar 
              dataKey="sales2025" 
              fill="hsl(38, 92%, 50%)" 
              radius={[3, 3, 0, 0]}
              name="2025"
            />
            <Bar 
              dataKey="sales2026" 
              fill="hsl(150, 70%, 45%)" 
              radius={[3, 3, 0, 0]}
              name="2026"
            >
              <LabelList 
                dataKey="change2026vs2025" 
                position="top" 
                style={{ 
                  fontSize: 8, 
                  fontWeight: 600,
                  fill: "hsl(215, 20%, 55%)",
                }}
                offset={5}
                formatter={(value: string) => value === "-100%" || value === "0%" ? "" : value}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
