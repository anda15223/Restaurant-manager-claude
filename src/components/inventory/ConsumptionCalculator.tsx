import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Calculator, TrendingDown, CheckCircle2, AlertCircle } from "lucide-react";
import { useCalculateConsumption } from "@/hooks/useCalculateConsumption";
import { useLocationsNew } from "@/hooks/useLocationsNew";
import { toast } from "sonner";
import { format, subDays } from "date-fns";

export function ConsumptionCalculator() {
  const { calculate, isCalculating, lastResult } = useCalculateConsumption();
  const { data: locations = [] } = useLocationsNew();

  const today = format(new Date(), "yyyy-MM-dd");
  const [selectedLocation, setSelectedLocation] = useState("");
  const [dateFrom, setDateFrom] = useState(today);
  const [dateTo, setDateTo] = useState(today);

  const handleCalculate = async () => {
    if (!selectedLocation) {
      toast.error("Please select a location");
      return;
    }
    try {
      const result = await calculate({
        location: selectedLocation,
        date_from: dateFrom,
        date_to: dateTo,
      });
      toast.success(
        `Processed ${result.consumption_records_created} consumption records, ${result.inventory_movements_posted} movements posted`
      );
    } catch {
      // Error already shown by hook
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Calculator className="h-5 w-5" />
        <h2 className="text-lg font-semibold">Theoretical Consumption</h2>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Calculate Consumption from Sales</CardTitle>
          <p className="text-sm text-muted-foreground">
            Deducts theoretical ingredient usage from the stock ledger based on POS sales × recipe definitions.
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <Label>Location</Label>
              <Select value={selectedLocation} onValueChange={setSelectedLocation}>
                <SelectTrigger>
                  <SelectValue placeholder="Select location" />
                </SelectTrigger>
                <SelectContent>
                  {locations
                    .filter((l) => (l as any).is_active !== false)
                    .map((l) => (
                      <SelectItem key={l.id} value={l.name}>
                        {l.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>From Date</Label>
              <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
            </div>
            <div>
              <Label>To Date</Label>
              <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Button onClick={handleCalculate} disabled={isCalculating || !selectedLocation}>
              <TrendingDown className="h-4 w-4 mr-1" />
              {isCalculating ? "Calculating…" : "Calculate & Post"}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                const yesterday = format(subDays(new Date(), 1), "yyyy-MM-dd");
                setDateFrom(yesterday);
                setDateTo(yesterday);
              }}
            >
              Yesterday
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                const weekAgo = format(subDays(new Date(), 7), "yyyy-MM-dd");
                setDateFrom(weekAgo);
                setDateTo(today);
              }}
            >
              Last 7 days
            </Button>
          </div>
        </CardContent>
      </Card>

      {lastResult && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              {lastResult.success ? (
                <CheckCircle2 className="h-4 w-4 text-primary" />
              ) : (
                <AlertCircle className="h-4 w-4 text-destructive" />
              )}
              Calculation Result
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="text-center p-3 rounded-lg bg-muted/50">
                <p className="text-2xl font-bold">{lastResult.sales_lines_found}</p>
                <p className="text-xs text-muted-foreground">Sales Lines</p>
              </div>
              <div className="text-center p-3 rounded-lg bg-muted/50">
                <p className="text-2xl font-bold">{lastResult.sales_lines_with_recipes}</p>
                <p className="text-xs text-muted-foreground">With Recipes</p>
              </div>
              <div className="text-center p-3 rounded-lg bg-muted/50">
                <p className="text-2xl font-bold">{lastResult.consumption_records_created}</p>
                <p className="text-xs text-muted-foreground">Consumption Records</p>
              </div>
              <div className="text-center p-3 rounded-lg bg-muted/50">
                <p className="text-2xl font-bold">{lastResult.inventory_movements_posted}</p>
                <p className="text-xs text-muted-foreground">Movements Posted</p>
              </div>
            </div>
            <div className="mt-3 flex gap-2 flex-wrap">
              <Badge variant="outline">{lastResult.location}</Badge>
              <Badge variant="secondary">{lastResult.date_from} → {lastResult.date_to}</Badge>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
