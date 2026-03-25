import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { TrendingUp, TrendingDown, Minus } from "lucide-react";
import { cn } from "@/lib/utils";
import { ProfitMetric } from "@/hooks/useGroupProfitData";

interface ProfitLossCardProps {
  metric: ProfitMetric;
  delay?: number;
}

export function ProfitLossCard({ metric, delay = 0 }: ProfitLossCardProps) {
  const isProfit = metric.profit > 0;
  const isLoss = metric.profit < 0;
  const isBreakEven = metric.profit === 0;

  const formatCurrency = (value: number) => {
    return Math.round(value).toLocaleString("da-DK");
  };

  const formatPercent = (value: number) => {
    return value.toFixed(1);
  };

  return (
    <Card 
      className={cn(
        "relative overflow-hidden transition-all duration-300 hover:shadow-lg",
        isProfit && "border-success/30 bg-success/5",
        isLoss && "border-destructive/30 bg-destructive/5",
        isBreakEven && "border-muted"
      )}
      style={{ animationDelay: `${delay}ms` }}
    >
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm font-medium text-foreground">
            {metric.label}
          </CardTitle>
          <div className={cn(
            "flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium",
            isProfit && "bg-success/20 text-success",
            isLoss && "bg-destructive/20 text-destructive",
            isBreakEven && "bg-muted text-muted-foreground"
          )}>
            {isProfit && <TrendingUp className="h-3 w-3" />}
            {isLoss && <TrendingDown className="h-3 w-3" />}
            {isBreakEven && <Minus className="h-3 w-3" />}
            {formatPercent(metric.profitMargin)}%
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {/* Profit/Loss Amount */}
        <div>
          <p className={cn(
            "text-2xl font-bold tracking-tight",
            isProfit && "text-success",
            isLoss && "text-destructive",
            isBreakEven && "text-foreground"
          )}>
            {isLoss ? "-" : ""}{formatCurrency(Math.abs(metric.profit))} DKK
          </p>
          <p className="text-xs text-foreground/70">
            Operating Profit (excl. VAT)
          </p>
        </div>

        {/* Breakdown */}
        <div className="space-y-1.5 border-t border-border/50 pt-3 text-xs">
          <div className="flex justify-between">
            <span className="text-foreground/80">Net Revenue</span>
            <span className="font-medium text-foreground">{formatCurrency(metric.revenueNet)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-foreground/80">COGS (28%)</span>
            <span className="font-medium text-destructive">-{formatCurrency(metric.cogs)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-foreground/80">Rent</span>
            <span className="font-medium text-destructive">-{formatCurrency(metric.rent)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-foreground/80">Labor</span>
            <span className="font-medium text-destructive">-{formatCurrency(metric.laborCost)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-foreground/80">Management</span>
            <span className="font-medium text-destructive">-{formatCurrency(metric.managementCost)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-foreground/80">Other</span>
            <span className="font-medium text-destructive">-{formatCurrency(metric.otherCost)}</span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
