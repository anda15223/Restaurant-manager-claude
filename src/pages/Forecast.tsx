// Forecast page with batch recipe support
import { useState, lazy, Suspense } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { format } from "date-fns";
import { ArrowLeft, TrendingUp, ChefHat, Package, CalendarIcon, ClipboardList, Printer, SlidersHorizontal, BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useForecastData, useForecastIngredients, ForecastItem } from "@/hooks/useForecastData";
import { useLocations } from "@/hooks/useLocations";
import { useMyLocations, useIsAdmin } from "@/hooks/useUserLocations";
import { Skeleton } from "@/components/ui/skeleton";
import { RecipeManager } from "@/components/inventory/RecipeManager";

const DRINK_KEYWORDS = [
  "riesling", "wine", "bottle", "glass", "beer", "prosecco", "champagne",
  "spumante", "millesimato", "cocktail", "spritz", "aperol", "gin", "tonic",
  "vodka", "rum", "whisky", "whiskey", "soda", "juice", "water", "cola",
  "coffee", "espresso", "latte", "cappuccino", "tea", "mocktail", "sangria",
  "cider", "mojito", "margarita", "negroni", "daiquiri", "hugo",
  "drikkevarer", "drink", "øl", "vin", "vand",
];

function isDrink(name: string): boolean {
  const lower = name.toLowerCase();
  return DRINK_KEYWORDS.some((kw) => lower.includes(kw));
}

const Forecast = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const locationParam = searchParams.get("location") || "";

  const { data: allLocations = [] } = useLocations();
  const { data: myLocations } = useMyLocations();
  const { data: isAdmin } = useIsAdmin();

  const availableLocations = isAdmin
    ? allLocations
    : allLocations.filter((l) => myLocations?.includes(l.name));

  const location = locationParam || availableLocations[0]?.name || "";

  const [targetDate, setTargetDate] = useState<Date>(new Date());
  const [method, setMethod] = useState<"weekday" | "trailing30">("weekday");
  const [expectedSales, setExpectedSales] = useState<string>("");
  const [view, setView] = useState<"products" | "ingredients" | "recipes">("products");
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [prepListOpen, setPrepListOpen] = useState(false);
  const [prepBuffer, setPrepBuffer] = useState(20);

  const expectedNum = expectedSales ? Number(expectedSales) : undefined;

  const { data: forecast, isLoading } = useForecastData(location, targetDate, method, expectedNum);
  const forecastItems: ForecastItem[] = forecast?.items || [];
  const { data: forecastResult, isLoading: ingredientsLoading } = useForecastIngredients(location, view === "ingredients" ? forecastItems : []);
  const ingredientsList = forecastResult?.ingredients || [];
  const batchList = forecastResult?.batches || [];

  const handleLocationChange = (loc: string) => {
    setSearchParams({ location: loc });
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-4xl p-4 space-y-4">
        {/* Header */}
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate("/")}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
              <ChefHat className="h-5 w-5 text-primary" />
              Forecast Prep List
            </h1>
            <p className="text-xs text-muted-foreground">Predict product demand based on historical sales</p>
          </div>
        </div>

        {/* Controls */}
        <Card>
          <CardContent className="pt-4 space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {/* Location */}
              <div className="space-y-1">
                <Label className="text-xs">Location</Label>
                <Select value={location} onValueChange={handleLocationChange}>
                  <SelectTrigger className="h-9 text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {availableLocations.map((l) => (
                      <SelectItem key={l.id} value={l.name}>{l.shortName || l.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Date */}
              <div className="space-y-1">
                <Label className="text-xs">Forecast Date</Label>
                <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
                  <PopoverTrigger asChild>
                    <Button variant="outline" className={cn("h-9 w-full justify-start text-sm", !targetDate && "text-muted-foreground")}>
                      <CalendarIcon className="mr-1 h-3.5 w-3.5" />
                      {format(targetDate, "EEE, MMM d")}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar
                      mode="single"
                      selected={targetDate}
                      onSelect={(d) => { if (d) { setTargetDate(d); setCalendarOpen(false); } }}
                      className="pointer-events-auto"
                    />
                  </PopoverContent>
                </Popover>
              </div>

              {/* Method */}
              <div className="space-y-1">
                <Label className="text-xs">Method</Label>
                <Select value={method} onValueChange={(v) => setMethod(v as any)}>
                  <SelectTrigger className="h-9 text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="weekday">Same weekday avg</SelectItem>
                    <SelectItem value="trailing30">30-day avg</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Expected Sales */}
              <div className="space-y-1">
                <Label className="text-xs">Expected Sales (DKK)</Label>
                <Input
                  type="number"
                  placeholder={forecast?.totalAvgRevenue ? `Avg: ${forecast.totalAvgRevenue}` : "Auto"}
                  value={expectedSales}
                  onChange={(e) => setExpectedSales(e.target.value)}
                  className="h-9 text-sm"
                />
              </div>
            </div>

            {forecast && (
              <div className="flex items-center gap-3 text-sm">
                <Badge variant="secondary" className="gap-1">
                  <TrendingUp className="h-3 w-3" />
                  Avg daily: {forecast.totalAvgRevenue} DKK
                </Badge>
                {expectedNum && (
                  <Badge variant="outline" className="gap-1">
                    Target: {expectedNum} DKK
                    <span className="text-muted-foreground">
                      ({Math.round((expectedNum / (forecast.totalAvgRevenue || 1)) * 100)}% of avg)
                    </span>
                  </Badge>
                )}
                <Badge variant="outline">{forecastItems.length} products</Badge>
                <div className="ml-auto">
                  <Button
                    size="sm"
                    className="gap-1.5"
                    onClick={() => setPrepListOpen(true)}
                    disabled={forecastItems.length === 0}
                  >
                    <ClipboardList className="h-3.5 w-3.5" />
                    Prep List
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* View Toggle */}
        <Tabs value={view} onValueChange={(v) => setView(v as any)}>
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="products" className="gap-1.5">
              <Package className="h-3.5 w-3.5" /> Forecast
            </TabsTrigger>
            <TabsTrigger value="ingredients" className="gap-1.5">
              <ChefHat className="h-3.5 w-3.5" /> Ingredients
            </TabsTrigger>
            <TabsTrigger value="recipes" className="gap-1.5">
              <BookOpen className="h-3.5 w-3.5" /> Recipes
            </TabsTrigger>
          </TabsList>

          <TabsContent value="products">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  Predicted quantities for {format(targetDate, "EEEE, MMM d")}
                </CardTitle>
              </CardHeader>
              <CardContent>
                {isLoading ? (
                  <div className="space-y-2">
                    {[...Array(8)].map((_, i) => <Skeleton key={i} className="h-8 w-full" />)}
                  </div>
                ) : forecastItems.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-8 text-center">No historical sales data found for this location in the last 30 days.</p>
                ) : (
                  <div className="space-y-0.5">
                    {/* Header */}
                    <div className="grid grid-cols-[1fr_60px_70px_55px_70px_70px] gap-1 text-[10px] font-medium text-muted-foreground uppercase tracking-wider px-2 pb-1 border-b">
                      <span>Product</span>
                      <span className="text-right">Avg Qty</span>
                      <span className="text-right">Avg Rev</span>
                      <span className="text-right">Share</span>
                      <span className="text-right">Fcst Qty</span>
                      <span className="text-right">Fcst Rev</span>
                    </div>
                    {forecastItems.map((item, i) => (
                      <div
                        key={item.pos_item_name}
                        className={cn(
                          "grid grid-cols-[1fr_60px_70px_55px_70px_70px] gap-1 items-center px-2 py-1.5 text-sm rounded-sm",
                          i % 2 === 0 ? "bg-muted/30" : ""
                        )}
                      >
                        <span className="truncate font-medium text-foreground">{item.pos_item_name}</span>
                        <span className="text-right text-muted-foreground">{item.avgQty}</span>
                        <span className="text-right text-muted-foreground">{item.avgRevenue}</span>
                        <span className="text-right">
                          <Badge variant={item.revenuePct >= 10 ? "default" : "secondary"} className="text-[10px] px-1 py-0">
                            {item.revenuePct}%
                          </Badge>
                        </span>
                        <span className="text-right font-semibold text-foreground">{item.forecastQty}</span>
                        <span className="text-right font-semibold text-primary">{item.forecastRevenue}</span>
                      </div>
                    ))}
                    {/* Totals */}
                    <div className="grid grid-cols-[1fr_60px_70px_55px_70px_70px] gap-1 items-center px-2 py-2 text-sm font-bold border-t mt-1">
                      <span>Total</span>
                      <span className="text-right">{Math.round(forecastItems.reduce((s, i) => s + i.avgQty, 0))}</span>
                      <span className="text-right">{Math.round(forecastItems.reduce((s, i) => s + i.avgRevenue, 0))}</span>
                      <span className="text-right">100%</span>
                      <span className="text-right">{Math.round(forecastItems.reduce((s, i) => s + i.forecastQty, 0))}</span>
                      <span className="text-right text-primary">{Math.round(forecastItems.reduce((s, i) => s + i.forecastRevenue, 0))}</span>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="ingredients">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  Ingredients needed for {format(targetDate, "EEEE, MMM d")}
                </CardTitle>
              </CardHeader>
              <CardContent>
                {ingredientsLoading ? (
                  <div className="space-y-2">
                    {[...Array(6)].map((_, i) => <Skeleton key={i} className="h-8 w-full" />)}
                  </div>
                ) : ingredientsList.length === 0 && batchList.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-8 text-center">
                    No recipe data available. Link menu items to recipes to see ingredient breakdown.
                  </p>
                ) : (
                  <div className="space-y-4">
                    {/* Batch production section */}
                    {batchList.length > 0 && (
                      <div className="space-y-2">
                        <h3 className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                          <ChefHat className="h-4 w-4 text-primary" /> Batch Production
                        </h3>
                        {batchList.map((batch) => (
                          <Card key={batch.recipe_id} className="border-primary/20">
                            <CardContent className="py-3 space-y-2">
                              <div className="flex items-center justify-between">
                                <span className="font-semibold text-sm">{batch.recipe_name}</span>
                                <Badge className="text-sm">{batch.batches_needed} batch{batch.batches_needed > 1 ? "es" : ""}</Badge>
                              </div>
                              {batch.notes && (
                                <p className="text-xs text-amber-600 dark:text-amber-400 bg-amber-500/10 rounded px-2 py-1">
                                  📋 {batch.notes}
                                </p>
                              )}
                              <div className="space-y-0.5">
                                {batch.ingredients.map((ing, i) => (
                                  <div key={i} className="grid grid-cols-[1fr_70px_70px_50px] gap-1 text-xs px-1 py-0.5">
                                    <span className="text-muted-foreground">{ing.product_name}</span>
                                    <span className="text-right text-muted-foreground">{ing.qty_per_batch}/batch</span>
                                    <span className="text-right font-semibold text-primary">{ing.total_qty}</span>
                                    <span className="text-right text-muted-foreground">{ing.unit}</span>
                                  </div>
                                ))}
                              </div>
                            </CardContent>
                          </Card>
                        ))}
                      </div>
                    )}

                    {/* All raw ingredients */}
                    <div className="space-y-0.5">
                      <h3 className="text-sm font-semibold text-foreground mb-1">All Raw Ingredients</h3>
                      <div className="grid grid-cols-[1fr_80px_60px] gap-2 text-[10px] font-medium text-muted-foreground uppercase tracking-wider px-2 pb-1 border-b">
                        <span>Ingredient</span>
                        <span className="text-right">Quantity</span>
                        <span className="text-right">Unit</span>
                      </div>
                      {ingredientsList.map((ing, i) => (
                        <div
                          key={`${ing.product_id}-${ing.unit}`}
                          className={cn(
                            "grid grid-cols-[1fr_80px_60px] gap-2 items-center px-2 py-1.5 text-sm rounded-sm",
                            i % 2 === 0 ? "bg-muted/30" : ""
                          )}
                        >
                          <span className="font-medium text-foreground">{ing.product_name}</span>
                          <span className="text-right font-semibold text-primary">{ing.total_qty}</span>
                          <span className="text-right text-muted-foreground">{ing.unit}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="recipes">
            <RecipeManager />
          </TabsContent>
        </Tabs>

        {/* Prep List Dialog */}
        <Dialog open={prepListOpen} onOpenChange={setPrepListOpen}>
          <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <ClipboardList className="h-5 w-5 text-primary" />
                Prep List — {format(targetDate, "EEE, MMM d")}
              </DialogTitle>
              <p className="text-xs text-muted-foreground">
                Food items only • Drag slider to adjust extra prep buffer
              </p>
            </DialogHeader>

            {/* Prep Buffer Slider */}
            <div className="flex items-center gap-3 px-2 py-2 rounded-md bg-muted/40 border">
              <SlidersHorizontal className="h-4 w-4 text-muted-foreground shrink-0" />
              <div className="flex-1 space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Extra prep buffer</span>
                  <span className="font-bold text-primary text-sm">+{prepBuffer}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={prepBuffer}
                  onChange={(e) => setPrepBuffer(Number(e.target.value))}
                  className="w-full h-2 rounded-lg appearance-none cursor-pointer accent-primary bg-muted"
                />
                <div className="flex justify-between text-[10px] text-muted-foreground">
                  <span>Next day (0%)</span>
                  <span>Week prep (50-100%)</span>
                </div>
              </div>
            </div>

            <div className="space-y-0.5 mt-2">
              <div className="grid grid-cols-[1fr_70px_70px] gap-2 text-[10px] font-medium text-muted-foreground uppercase tracking-wider px-2 pb-1 border-b">
                <span>Product</span>
                <span className="text-right">Forecast</span>
                <span className="text-right">Prep Qty</span>
              </div>
              {forecastItems
                .filter((item) => !isDrink(item.pos_item_name))
                .map((item, i) => {
                  const prepQty = Math.ceil(item.forecastQty * (1 + prepBuffer / 100));
                  return (
                    <div
                      key={item.pos_item_name}
                      className={cn(
                        "grid grid-cols-[1fr_70px_70px] gap-2 items-center px-2 py-2 text-sm rounded-sm",
                        i % 2 === 0 ? "bg-muted/30" : ""
                      )}
                    >
                      <span className="font-medium text-foreground">{item.pos_item_name}</span>
                      <span className="text-right text-muted-foreground">{item.forecastQty}</span>
                      <span className="text-right font-bold text-primary text-base">{prepQty}</span>
                    </div>
                  );
                })}
              {(() => {
                const foodItems = forecastItems.filter((item) => !isDrink(item.pos_item_name));
                const totalForecast = Math.round(foodItems.reduce((s, i) => s + i.forecastQty, 0));
                const totalPrep = foodItems.reduce((s, i) => s + Math.ceil(i.forecastQty * (1 + prepBuffer / 100)), 0);
                return (
                  <div className="grid grid-cols-[1fr_70px_70px] gap-2 items-center px-2 py-2 text-sm font-bold border-t mt-1">
                    <span>Total</span>
                    <span className="text-right">{totalForecast}</span>
                    <span className="text-right text-primary">{totalPrep}</span>
                  </div>
                );
              })()}
            </div>
            <div className="flex justify-end mt-3">
              <Button variant="outline" size="sm" className="gap-1.5" onClick={() => window.print()}>
                <Printer className="h-3.5 w-3.5" />
                Print
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
};

export default Forecast;
