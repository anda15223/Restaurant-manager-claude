import { cn } from "@/lib/utils";

interface LaborMetric {
  label: string;
  cost: string;
  percentage: number;
  target: number;
  revenueWithoutVat: number;
}

interface LaborCostCardProps {
  metrics: LaborMetric[];
}

function getStatusColor(percentage: number, target: number) {
  // Green if below target, red if above
  return percentage <= target ? "bg-success" : "bg-destructive";
}

function getStatusTextColor(percentage: number, target: number) {
  // Green if below target, red if above
  return percentage <= target ? "text-success" : "text-destructive";
}

export function LaborCostCard({ metrics }: LaborCostCardProps) {
  // Get target from first metric (all should have same target for now)
  const target = metrics[0]?.target || 30;
  
  return (
    <div className="rounded-xl border border-border/50 bg-card p-6 transition-all duration-300 hover:border-primary/30 hover:shadow-card-hover">
      <div className="mb-6">
        <h3 className="text-lg font-semibold text-foreground">Labor Cost</h3>
        <p className="text-sm text-muted-foreground">
          Cost as % of revenue (ex. VAT) · Target: {target}%
        </p>
      </div>

      <div className="space-y-5">
        {metrics.map((metric, index) => (
          <div key={metric.label} className="space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-sm font-medium text-foreground">{metric.label}</span>
                <span className="ml-2 text-sm text-muted-foreground">{metric.cost} DKK</span>
              </div>
              <span
                className={cn(
                  "text-sm font-semibold",
                  getStatusTextColor(metric.percentage, metric.target)
                )}
              >
                {metric.percentage.toFixed(1)}%
              </span>
            </div>
            
            {/* Progress bar with target indicator */}
            <div className="relative h-3 w-full overflow-hidden rounded-full bg-muted">
              {/* Progress bar */}
              <div
                className={cn(
                  "absolute left-0 top-0 h-full rounded-full transition-all duration-500",
                  getStatusColor(metric.percentage, metric.target)
                )}
                style={{ 
                  width: `${Math.min(metric.percentage, 100)}%`,
                  animationDelay: `${index * 100}ms`
                }}
              />
              {/* Target line - thicker and more visible */}
              <div
                className="absolute top-0 h-full w-1 bg-foreground z-10 rounded-full shadow-md"
                style={{ left: `${Math.min(metric.target, 100)}%` }}
              />
            </div>
            
            {/* Revenue info */}
            <p className="text-xs text-muted-foreground">
              Revenue (ex. VAT): {(metric.revenueWithoutVat ?? 0).toLocaleString("da-DK", { maximumFractionDigits: 0 })} DKK
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
