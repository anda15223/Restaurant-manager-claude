import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";

interface PeriodData {
  today: number;
  week: number;
  month: number;
  year: number;
}

interface LocationLaborCardProps {
  locationName: string;
  laborData: PeriodData;
  salesData: PeriodData;
  target?: number;
}

const VAT_DIVISOR = 1.25;

function calculateLaborPercentage(laborCost: number, sales: number): number {
  const revenueWithoutVat = sales / VAT_DIVISOR;
  if (revenueWithoutVat === 0) return 0;
  return (laborCost / revenueWithoutVat) * 100;
}

function getStatusColor(percentage: number, target: number): string {
  if (percentage <= target) return "text-success";
  if (percentage <= target + 5) return "text-warning";
  return "text-destructive";
}

function getProgressColor(percentage: number, target: number): string {
  if (percentage <= target) return "bg-success";
  if (percentage <= target + 5) return "bg-warning";
  return "bg-destructive";
}

export function LocationLaborCard({ 
  locationName, 
  laborData, 
  salesData,
  target = 30
}: LocationLaborCardProps) {
  const monthPercentage = calculateLaborPercentage(laborData.month, salesData.month);
  const yearPercentage = calculateLaborPercentage(laborData.year, salesData.year);
  
  const periods = [
    { label: "Today", labor: laborData.today, sales: salesData.today },
    { label: "Week", labor: laborData.week, sales: salesData.week },
    { label: "Month", labor: laborData.month, sales: salesData.month },
    { label: "Year", labor: laborData.year, sales: salesData.year },
  ];

  return (
    <Card className="border-border/50 bg-card/50 backdrop-blur-sm overflow-hidden">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base font-medium">
            {locationName}
          </CardTitle>
          <span className={cn("text-lg font-bold", getStatusColor(monthPercentage, target))}>
            {monthPercentage.toFixed(1)}%
          </span>
        </div>
        {/* Visual percentage bar */}
        <div className="mt-2">
          <div className="relative h-2 w-full overflow-hidden rounded-full bg-secondary">
            <div 
              className={cn("h-full transition-all", getProgressColor(monthPercentage, target))}
              style={{ width: `${Math.min((monthPercentage / 50) * 100, 100)}%` }}
            />
          </div>
          <div className="flex justify-between mt-1 text-xs text-muted-foreground">
            <span>0%</span>
            <span className="text-primary">Target: {target}%</span>
            <span>50%</span>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-2">
        {periods.map((period, index) => {
          const percentage = calculateLaborPercentage(period.labor, period.sales);
          const isLast = index === periods.length - 1;
          
          return (
            <div 
              key={period.label}
              className={cn(
                "flex justify-between text-sm",
                isLast && "border-t pt-2"
              )}
            >
              <span className="text-muted-foreground">{period.label}</span>
              <div className="text-right flex items-center gap-2">
                <span className="text-xs text-muted-foreground">
                  {period.labor.toLocaleString("da-DK")} kr
                </span>
                <span className={cn(
                  "font-medium min-w-[50px] text-right",
                  getStatusColor(percentage, target),
                  isLast && "font-semibold"
                )}>
                  {percentage.toFixed(1)}%
                </span>
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
