import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";

interface BreakdownData {
  today: number;
  week: number;
  month: number;
  year: number;
}

interface LocationBreakdownCardProps {
  locationName: string;
  data: BreakdownData;
  totals: BreakdownData;
  unit?: string;
  highlightColor?: string;
}

function calculatePercentage(value: number, total: number): number {
  if (total === 0) return 0;
  return (value / total) * 100;
}

export function LocationBreakdownCard({ 
  locationName, 
  data, 
  totals, 
  unit = "kr",
  highlightColor = "primary"
}: LocationBreakdownCardProps) {
  const yearPercentage = calculatePercentage(data.year, totals.year);
  const monthPercentage = calculatePercentage(data.month, totals.month);
  
  return (
    <Card className="border-border/50 bg-card/50 backdrop-blur-sm overflow-hidden">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base font-medium">
            {locationName}
          </CardTitle>
          <span className="text-lg font-bold text-primary">
            {yearPercentage.toFixed(1)}%
          </span>
        </div>
        {/* Visual percentage bar */}
        <div className="mt-2">
          <Progress value={yearPercentage} className="h-2" />
        </div>
      </CardHeader>
      <CardContent className="space-y-2">
        <div className="flex justify-between text-sm">
          <span className="text-muted-foreground">Today</span>
          <div className="text-right">
            <span className="font-medium">{data.today.toLocaleString("da-DK")} {unit}</span>
            {totals.today > 0 && (
              <span className="ml-2 text-xs text-muted-foreground">
                ({calculatePercentage(data.today, totals.today).toFixed(1)}%)
              </span>
            )}
          </div>
        </div>
        <div className="flex justify-between text-sm">
          <span className="text-muted-foreground">Week</span>
          <div className="text-right">
            <span className="font-medium">{data.week.toLocaleString("da-DK")} {unit}</span>
            {totals.week > 0 && (
              <span className="ml-2 text-xs text-muted-foreground">
                ({calculatePercentage(data.week, totals.week).toFixed(1)}%)
              </span>
            )}
          </div>
        </div>
        <div className="flex justify-between text-sm">
          <span className="text-muted-foreground">Month</span>
          <div className="text-right">
            <span className="font-medium">{data.month.toLocaleString("da-DK")} {unit}</span>
            {totals.month > 0 && (
              <span className="ml-2 text-xs text-muted-foreground">
                ({calculatePercentage(data.month, totals.month).toFixed(1)}%)
              </span>
            )}
          </div>
        </div>
        <div className="flex justify-between text-sm border-t pt-2">
          <span className="text-muted-foreground">Year</span>
          <div className="text-right">
            <span className="font-semibold text-primary">{data.year.toLocaleString("da-DK")} {unit}</span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
