import { Target, TrendingUp, TrendingDown, Percent } from "lucide-react";
import { cn } from "@/lib/utils";

// Variable cost rates
const COGS_RATE = 0.28; // 28% for all shops

// Fixed costs (group-level, split equally between 4 locations for individual views)
const MANAGEMENT_SALARIES = 200000; // 200,000 DKK/month
const OTHER_EXPENSES = 100000; // 100,000 DKK/month
const NUM_LOCATIONS = 5;

// Rent as % of revenue per location
const RENT_RATES: Record<string, number> = {
  "The Fish Bistro": 0.23,
  "The Fish Project Helsingor": 0.16,
  "The Fish Project Zoo": 0.24,
  "Gaia Aarhus": 0.21,
  "The Fish Project Reffen": 0.25,
};

interface LocationRevenue {
  location: string;
  revenue: number;
}

interface BreakEvenCardProps {
  currentRevenue: number;
  fixedCosts: number; // Labor costs + other fixed costs
  laborCosts?: number;
  locationBreakdown?: LocationRevenue[]; // For weighted rent calculation (group view)
  location?: string; // For individual location view
  isLoading?: boolean;
}

// Calculate weighted average rent rate based on revenue contribution
function calculateWeightedRentRate(locationBreakdown?: LocationRevenue[]): number {
  if (!locationBreakdown || locationBreakdown.length === 0) {
    // Default to average of all rates
    const rates = Object.values(RENT_RATES);
    return rates.reduce((a, b) => a + b, 0) / rates.length;
  }

  const totalRevenue = locationBreakdown.reduce((sum, loc) => sum + loc.revenue, 0);
  if (totalRevenue === 0) return 0.21; // Default fallback

  const weightedRent = locationBreakdown.reduce((sum, loc) => {
    const rentRate = RENT_RATES[loc.location] || 0.21;
    return sum + (rentRate * loc.revenue);
  }, 0);

  return weightedRent / totalRevenue;
}

export function BreakEvenCard({ 
  currentRevenue, 
  fixedCosts,
  laborCosts = 0,
  locationBreakdown,
  location,
  isLoading 
}: BreakEvenCardProps) {
  // Determine if this is a single location view or group view
  const isLocationView = !!location;
  
  // For location view, use the location's specific rent rate
  // For group view, calculate weighted average from locationBreakdown
  const rentRate = isLocationView 
    ? (RENT_RATES[location] || 0.21)
    : calculateWeightedRentRate(locationBreakdown);
  
  // For location view, split management salaries and other expenses equally
  const managementSalariesShare = isLocationView 
    ? MANAGEMENT_SALARIES / NUM_LOCATIONS 
    : MANAGEMENT_SALARIES;
  const otherExpensesShare = isLocationView 
    ? OTHER_EXPENSES / NUM_LOCATIONS 
    : OTHER_EXPENSES;
  
  // Total variable cost rate = COGS + Rent
  const totalVariableRate = COGS_RATE + rentRate;
  
  // Contribution margin = 1 - Total Variable Cost %
  const contributionMargin = 1 - totalVariableRate;
  
  // Total fixed costs = Labor + Management Salaries + Other Expenses (split for location view)
  const totalFixedCosts = fixedCosts + managementSalariesShare + otherExpensesShare;
  
  // Break-even = Fixed Costs / Contribution Margin
  const breakEvenTarget = totalFixedCosts > 0 && contributionMargin > 0 
    ? totalFixedCosts / contributionMargin 
    : 0;
  
  // Variable costs for current revenue
  const variableCosts = currentRevenue * totalVariableRate;
  const cogsCosts = currentRevenue * COGS_RATE;
  const rentCosts = currentRevenue * rentRate;
  
  const progress = breakEvenTarget > 0 ? (currentRevenue / breakEvenTarget) * 100 : 0;
  const remaining = breakEvenTarget - currentRevenue;
  const isAchieved = currentRevenue >= breakEvenTarget;

  // Dummy values when no real data
  const hasDummyData = fixedCosts === 0 && laborCosts === 0;
  const dummyRentRate = 0.21; // Average
  const dummyTotalVariable = COGS_RATE + dummyRentRate; // 49%
  const dummyContribution = 1 - dummyTotalVariable; // 51%
  
  const dummyManagement = isLocationView ? MANAGEMENT_SALARIES / NUM_LOCATIONS : MANAGEMENT_SALARIES;
  const dummyOther = isLocationView ? OTHER_EXPENSES / NUM_LOCATIONS : OTHER_EXPENSES;
  const dummyTotalFixed = 160000 + dummyManagement + dummyOther;
  
  const displayRevenue = hasDummyData ? 420000 : currentRevenue;
  const displayTarget = hasDummyData ? dummyTotalFixed / dummyContribution : breakEvenTarget;
  const displayCogs = hasDummyData ? 420000 * COGS_RATE : cogsCosts;
  const displayRent = hasDummyData ? 420000 * dummyRentRate : rentCosts;
  const displayLaborCosts = hasDummyData ? 160000 : fixedCosts;
  const displayManagement = hasDummyData ? dummyManagement : managementSalariesShare;
  const displayOtherExpenses = hasDummyData ? dummyOther : otherExpensesShare;
  const displayTotalFixed = hasDummyData ? dummyTotalFixed : totalFixedCosts;
  const displayRentRate = hasDummyData ? dummyRentRate : rentRate;
  const displayContribution = hasDummyData ? dummyContribution : contributionMargin;
  const displayProgress = hasDummyData ? (420000 / (displayTotalFixed / dummyContribution)) * 100 : progress;
  const displayRemaining = hasDummyData ? (displayTotalFixed / dummyContribution) - 420000 : remaining;
  const displayAchieved = hasDummyData ? false : isAchieved;

  return (
    <div className="rounded-xl border border-border/50 bg-card p-4 sm:p-6 transition-all duration-300 hover:border-primary/30 hover:shadow-card-hover">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10">
            <Target className="h-4 w-4 text-primary" />
          </div>
          <h3 className="text-lg font-semibold text-foreground">Break-Even</h3>
        </div>
        
        {/* Status badge */}
        <div
          className={cn(
            "flex items-center gap-1 rounded-full px-2.5 py-1 text-sm font-bold",
            displayAchieved 
              ? "bg-success/15 text-success" 
              : "bg-warning/15 text-warning"
          )}
        >
          {displayAchieved ? (
            <>
              <TrendingUp className="h-3.5 w-3.5" />
              <span>Achieved</span>
            </>
          ) : (
            <>
              <TrendingDown className="h-3.5 w-3.5" />
              <span>{displayProgress.toFixed(0)}%</span>
            </>
          )}
        </div>
      </div>

      {/* Cost breakdown */}
      <div className="mb-4 p-2 sm:p-3 rounded-lg bg-muted/30 space-y-2">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
          <Percent className="h-3 w-3" />
          Variable Cost Structure
        </div>
        <div className="space-y-1 text-xs sm:text-sm">
          <div className="flex justify-between">
            <span className="text-muted-foreground">COGS</span>
            <span className="font-medium text-foreground">{(COGS_RATE * 100).toFixed(0)}%</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Rent (weighted avg)</span>
            <span className="font-medium text-foreground">{(displayRentRate * 100).toFixed(0)}%</span>
          </div>
          <div className="flex justify-between pt-1 border-t border-border/30">
            <span className="text-muted-foreground font-medium">Total Variable</span>
            <span className="font-semibold text-foreground">{((COGS_RATE + displayRentRate) * 100).toFixed(0)}%</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground font-medium">Contribution Margin</span>
            <span className="font-semibold text-success">{(displayContribution * 100).toFixed(0)}%</span>
          </div>
        </div>
        
        <div className="pt-2 mt-2 border-t border-border/50 space-y-1 text-xs sm:text-sm">
          <div className="flex justify-between">
            <span className="text-muted-foreground">COGS (est.)</span>
            <span className="font-medium text-foreground truncate ml-2">
              {displayCogs.toLocaleString("da-DK", { maximumFractionDigits: 0 })} DKK
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Rent (est.)</span>
            <span className="font-medium text-foreground truncate ml-2">
              {displayRent.toLocaleString("da-DK", { maximumFractionDigits: 0 })} DKK
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Labor Cost</span>
            <span className="font-medium text-foreground truncate ml-2">
              {displayLaborCosts.toLocaleString("da-DK", { maximumFractionDigits: 0 })} DKK
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Mgmt Salaries</span>
            <span className="font-medium text-foreground truncate ml-2">
              {displayManagement.toLocaleString("da-DK", { maximumFractionDigits: 0 })} DKK
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Other Expenses</span>
            <span className="font-medium text-foreground truncate ml-2">
              {displayOtherExpenses.toLocaleString("da-DK", { maximumFractionDigits: 0 })} DKK
            </span>
          </div>
          <div className="flex justify-between pt-1 border-t border-border/30">
            <span className="text-muted-foreground font-medium">Total Fixed</span>
            <span className="font-semibold text-foreground truncate ml-2">
              {displayTotalFixed.toLocaleString("da-DK", { maximumFractionDigits: 0 })} DKK
            </span>
          </div>
        </div>
      </div>
      
      {/* Current vs Target */}
      <div className="space-y-3">
        <div className="flex items-baseline justify-between">
          <span className="text-sm text-muted-foreground">Current Revenue</span>
          <span className="text-lg sm:text-2xl font-bold text-foreground">
            {displayRevenue.toLocaleString("da-DK", { maximumFractionDigits: 0 })} <span className="text-sm sm:text-lg font-medium text-muted-foreground">DKK</span>
          </span>
        </div>
        
        <div className="flex items-baseline justify-between">
          <span className="text-sm text-muted-foreground">Break-Even Target</span>
          <span className="text-base sm:text-lg font-semibold text-foreground/80">
            {displayTarget.toLocaleString("da-DK", { maximumFractionDigits: 0 })} <span className="text-xs sm:text-sm font-medium text-muted-foreground">DKK</span>
          </span>
        </div>
      </div>
      
      {/* Progress bar */}
      <div className="mt-4">
        <div className="relative h-3 w-full overflow-hidden rounded-full bg-muted/50">
          {/* Target marker at 100% */}
          <div 
            className="absolute top-0 bottom-0 w-0.5 bg-foreground/40 z-10" 
            style={{ left: `${Math.min(100, (100 / 150) * 100)}%` }}
          />
          {/* Progress fill */}
          <div 
            className={cn(
              "h-full rounded-full transition-all duration-500 ease-out",
              displayAchieved ? "bg-success" : displayProgress >= 80 ? "bg-warning" : "bg-destructive"
            )}
            style={{ width: `${(Math.min(displayProgress, 150) / 150) * 100}%` }}
          />
        </div>
      </div>
      
      {/* Remaining or surplus */}
      <div className={cn(
        "mt-3 text-sm font-medium",
        displayAchieved ? "text-success" : "text-muted-foreground"
      )}>
        {displayAchieved ? (
          <>+{Math.abs(displayRemaining).toLocaleString("da-DK", { maximumFractionDigits: 0 })} DKK above break-even</>
        ) : (
          <>{displayRemaining.toLocaleString("da-DK", { maximumFractionDigits: 0 })} DKK to break-even</>
        )}
      </div>

      {hasDummyData && (
        <p className="mt-3 text-xs text-muted-foreground italic">
          * Showing placeholder values. Awaiting fixed cost data.
        </p>
      )}
    </div>
  );
}
