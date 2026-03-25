import { TrendingUp, TrendingDown, Package } from "lucide-react";
import { cn } from "@/lib/utils";

interface SupplierExpense {
  name: string;
  today: number;
  week: number;
  month: number;
  year: number;
}

interface COGSMetric {
  label: string;
  expense: string;
  cogsPercentage: number;
  previousPercentage: number;
}

interface COGSCardProps {
  suppliers: SupplierExpense[];
  salesData: {
    today: number;
    week: number;
    month: number;
    year: number;
  };
}

function getPercentageColor(percentage: number) {
  if (percentage > 35) return "text-destructive";
  if (percentage > 30) return "text-warning";
  return "text-success";
}

function getPercentageBgColor(percentage: number) {
  if (percentage > 35) return "bg-destructive/15";
  if (percentage > 30) return "bg-warning/15";
  return "bg-success/15";
}

export function COGSCard({ suppliers, salesData }: COGSCardProps) {
  // Calculate totals for each period
  const totals = {
    today: suppliers.reduce((sum, s) => sum + s.today, 0),
    week: suppliers.reduce((sum, s) => sum + s.week, 0),
    month: suppliers.reduce((sum, s) => sum + s.month, 0),
    year: suppliers.reduce((sum, s) => sum + s.year, 0),
  };

  // Calculate COGS percentages
  const cogsMetrics: COGSMetric[] = [
    {
      label: "Today",
      expense: totals.today.toLocaleString("da-DK"),
      cogsPercentage: salesData.today > 0 ? (totals.today / salesData.today) * 100 : 0,
      previousPercentage: 28.5, // Mock previous data for comparison
    },
    {
      label: "Week",
      expense: totals.week.toLocaleString("da-DK"),
      cogsPercentage: salesData.week > 0 ? (totals.week / salesData.week) * 100 : 0,
      previousPercentage: 29.2,
    },
    {
      label: "Month",
      expense: totals.month.toLocaleString("da-DK"),
      cogsPercentage: salesData.month > 0 ? (totals.month / salesData.month) * 100 : 0,
      previousPercentage: 30.1,
    },
    {
      label: "Year",
      expense: totals.year.toLocaleString("da-DK"),
      cogsPercentage: salesData.year > 0 ? (totals.year / salesData.year) * 100 : 0,
      previousPercentage: 29.8,
    },
  ];

  return (
    <div className="space-y-6">
      {/* COGS Overview */}
      <div className="rounded-xl border border-border/50 bg-card p-6 transition-all duration-300 hover:border-primary/30 hover:shadow-card-hover">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h3 className="text-lg font-semibold text-foreground">Cost of Goods Sold</h3>
            <p className="text-sm text-muted-foreground">COGS as % of sales</p>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
            <Package className="h-5 w-5 text-primary" />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {cogsMetrics.map((metric, index) => {
            const trend = metric.cogsPercentage - metric.previousPercentage;
            const isImproved = trend < 0; // Lower COGS is better

            return (
              <div
                key={metric.label}
                className="rounded-lg border border-border/30 bg-muted/30 p-4 transition-all duration-200 hover:bg-muted/50"
                style={{ animationDelay: `${index * 50}ms` }}
              >
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    {metric.label}
                  </span>
                  <div
                    className={cn(
                      "flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium",
                      getPercentageBgColor(metric.cogsPercentage),
                      getPercentageColor(metric.cogsPercentage)
                    )}
                  >
                    {isImproved ? (
                      <TrendingDown className="h-3 w-3" />
                    ) : (
                      <TrendingUp className="h-3 w-3" />
                    )}
                    {Math.abs(trend).toFixed(1)}%
                  </div>
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl font-bold text-foreground">
                    {metric.cogsPercentage.toFixed(1)}%
                  </span>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  {metric.expense} DKK
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Supplier Breakdown */}
      <div className="rounded-xl border border-border/50 bg-card p-6 transition-all duration-300 hover:border-primary/30 hover:shadow-card-hover">
        <div className="mb-6">
          <h3 className="text-lg font-semibold text-foreground">Supplier Expenses</h3>
          <p className="text-sm text-muted-foreground">Real-time data from suppliers</p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-border/50">
                <th className="pb-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Supplier
                </th>
                <th className="pb-3 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Today
                </th>
                <th className="pb-3 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Week
                </th>
                <th className="pb-3 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Month
                </th>
                <th className="pb-3 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Year
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/30">
              {suppliers.map((supplier, index) => (
                <tr
                  key={supplier.name}
                  className="transition-colors hover:bg-muted/30"
                  style={{ animationDelay: `${index * 30}ms` }}
                >
                  <td className="py-3">
                    <div className="flex items-center gap-2">
                      <div className="h-2 w-2 rounded-full bg-primary" />
                      <span className="font-medium text-foreground">{supplier.name}</span>
                    </div>
                  </td>
                  <td className="py-3 text-right text-sm text-muted-foreground">
                    {supplier.today.toLocaleString("da-DK")} DKK
                  </td>
                  <td className="py-3 text-right text-sm text-muted-foreground">
                    {supplier.week.toLocaleString("da-DK")} DKK
                  </td>
                  <td className="py-3 text-right text-sm text-muted-foreground">
                    {supplier.month.toLocaleString("da-DK")} DKK
                  </td>
                  <td className="py-3 text-right text-sm text-muted-foreground">
                    {supplier.year.toLocaleString("da-DK")} DKK
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-border/50 bg-muted/20">
                <td className="py-3 font-semibold text-foreground">Total</td>
                <td className="py-3 text-right font-semibold text-foreground">
                  {totals.today.toLocaleString("da-DK")} DKK
                </td>
                <td className="py-3 text-right font-semibold text-foreground">
                  {totals.week.toLocaleString("da-DK")} DKK
                </td>
                <td className="py-3 text-right font-semibold text-foreground">
                  {totals.month.toLocaleString("da-DK")} DKK
                </td>
                <td className="py-3 text-right font-semibold text-foreground">
                  {totals.year.toLocaleString("da-DK")} DKK
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Live sync indicator */}
        <div className="mt-4 flex items-center gap-2 rounded-lg bg-success/10 px-3 py-2">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-75"></span>
            <span className="relative inline-flex h-2 w-2 rounded-full bg-success"></span>
          </span>
          <span className="text-xs text-success">
            Live sync: BC Catering, Inco, Samhandel, Jeka
          </span>
        </div>
      </div>
    </div>
  );
}
