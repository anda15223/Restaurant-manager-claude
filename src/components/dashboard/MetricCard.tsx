import { TrendingUp, TrendingDown, Target } from "lucide-react";
import { cn } from "@/lib/utils";

interface MetricCardProps {
  title: string;
  value: string;
  currentNumeric?: number;
  lastYearValue?: string;
  lastYearLabel?: string;
  variance?: number;
  varianceLabel?: string;
  lastYearNumeric?: number;
  tertiaryValue?: string;
  tertiaryLabel?: string;
  delay?: number;
}

export function MetricCard({ 
  title, 
  value, 
  currentNumeric,
  lastYearValue, 
  lastYearLabel, 
  variance, 
  varianceLabel, 
  lastYearNumeric,
  tertiaryValue,
  tertiaryLabel,
  delay = 0 
}: MetricCardProps) {
  const isPositive = variance && variance > 0;
  const isNegative = variance && variance < 0;
  
  // Calculate percentage change
  const percentageChange = lastYearNumeric && lastYearNumeric > 0 && variance !== undefined
    ? (variance / lastYearNumeric) * 100
    : undefined;

  // Calculate progress towards last year's target (capped at 150% for display)
  const progressPercentage = lastYearNumeric && lastYearNumeric > 0 && currentNumeric !== undefined
    ? Math.min((currentNumeric / lastYearNumeric) * 100, 150)
    : 0;
  
  // Determine progress bar color based on performance
  const getProgressColor = () => {
    if (progressPercentage >= 100) return "bg-success"; // Exceeded target
    if (progressPercentage >= 80) return "bg-warning"; // Close to target (80%+)
    if (progressPercentage >= 50) return "bg-orange-500"; // Halfway there
    return "bg-destructive"; // Behind target
  };

  return (
    <div
      className="group relative overflow-hidden rounded-xl border border-border/50 bg-card p-6 transition-all duration-300 hover:border-primary/30 hover:shadow-card-hover"
      style={{ animationDelay: `${delay}ms` }}
    >
      {/* Subtle gradient overlay on hover */}
      <div className="absolute inset-0 bg-gradient-to-br from-primary/5 to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
      
      <div className="relative z-10">
        <div className="flex items-center justify-between mb-4">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {title}
          </span>
          {percentageChange !== undefined && (
            <div
              className={cn(
                "flex items-center gap-1 rounded-full px-2.5 py-1 text-sm font-bold",
                isPositive && "bg-success/15 text-success",
                isNegative && "bg-destructive/15 text-destructive",
                !isPositive && !isNegative && "bg-muted text-muted-foreground"
              )}
            >
              {isPositive && <TrendingUp className="h-3.5 w-3.5" />}
              {isNegative && <TrendingDown className="h-3.5 w-3.5" />}
              <span>
                {isPositive ? "+" : ""}
                {percentageChange.toFixed(1)}%
              </span>
            </div>
          )}
        </div>
        
        <div className="flex items-baseline gap-2">
          <span className="text-3xl font-bold tracking-tight text-foreground">
            {value}
          </span>
          <span className="text-lg font-medium text-muted-foreground">DKK</span>
        </div>
        
        {/* Progress bar towards last year's target */}
        {lastYearNumeric && lastYearNumeric > 0 && currentNumeric !== undefined && (
          <div className="mt-4">
            <div className="flex items-center justify-between mb-1.5">
               <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Target className="h-3 w-3" />
                <span>vs 2025 Target</span>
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
            <div className="relative h-2 w-full overflow-hidden rounded-full bg-muted/50">
              {/* Target marker at 100% */}
              <div 
                className="absolute top-0 bottom-0 w-0.5 bg-foreground/30 z-10" 
                style={{ left: `${Math.min(100, (100 / 150) * 100)}%` }}
              />
              {/* Progress fill */}
              <div 
                className={cn(
                  "h-full rounded-full transition-all duration-500 ease-out",
                  getProgressColor()
                )}
                style={{ width: `${(progressPercentage / 150) * 100}%` }}
              />
            </div>
          </div>
        )}
        
        {/* Variance in absolute DKK */}
        {variance !== undefined && (
          <div className={cn(
            "mt-3 text-sm font-medium",
            isPositive && "text-success",
            isNegative && "text-destructive",
            !isPositive && !isNegative && "text-muted-foreground"
          )}>
            {isPositive ? "+" : ""}{variance.toLocaleString("da-DK")} DKK {varianceLabel || ""}
          </div>
        )}
        
        {lastYearValue && (
          <div className="mt-3 rounded-lg bg-muted/50 px-3 py-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-foreground/70">
                {lastYearLabel || "Last year"}
              </span>
              <div className="flex items-baseline gap-1.5">
                <span className="text-sm font-semibold text-foreground/80">
                  {lastYearValue}
                </span>
                <span className="text-xs font-medium text-muted-foreground">DKK</span>
              </div>
            </div>
          </div>
        )}
        
        {tertiaryValue && (
          <div className="mt-1.5 rounded-lg bg-muted/40 px-3 py-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-foreground/70">
                {tertiaryLabel || "2024"}
              </span>
              <div className="flex items-baseline gap-1.5">
                <span className="text-sm font-semibold text-foreground/80">
                  {tertiaryValue}
                </span>
                <span className="text-xs font-medium text-muted-foreground">DKK</span>
              </div>
            </div>
          </div>
        )}
        
      </div>

      {/* Bottom accent line */}
      <div className="absolute bottom-0 left-0 h-0.5 w-full bg-gradient-to-r from-transparent via-primary/50 to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
    </div>
  );
}
