import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useNavigate, useSearchParams, Navigate } from "react-router-dom";
import { ArrowLeft, ShoppingCart, Package, BarChart3, Warehouse, MapPin, Loader2 } from "lucide-react";
import { useMyLocations, useIsAdmin } from "@/hooks/useUserLocations";
import { useLocations } from "@/hooks/useLocations";
import { Skeleton } from "@/components/ui/skeleton";
import { useRequireAdmin } from "@/hooks/useRequireAdmin";

const modules = [
  {
    title: "Purchases",
    description: "Supplier invoices, recurring costs & automation",
    icon: ShoppingCart,
    path: "/purchases",
  },
  {
    title: "Inventory",
    description: "Stock counts, deliveries & product management",
    icon: Package,
    path: "/inventory",
  },
  {
    title: "Stock Ledger",
    description: "Movement history, balances & date filtering",
    icon: BarChart3,
    path: "/stock",
  },
];

export default function StockManager() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const scopedLocation = searchParams.get("location") || undefined;
  const locQuery = scopedLocation ? `?location=${encodeURIComponent(scopedLocation)}` : "";

  const { data: myLocations = [], isLoading: locsLoading } = useMyLocations();
  const { data: isAdmin, isLoading: adminLoading } = useIsAdmin();
  const { data: allLocations = [] } = useLocations();
  const { hasAccess, isLoading: accessLoading } = useRequireAdmin();

  const isLoading = locsLoading || adminLoading || accessLoading;

  if (accessLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!hasAccess) {
    return <Navigate to="/" replace />;
  }

  // Determine which locations this user can access
  const availableLocations = isAdmin
    ? allLocations.map((l) => l.name)
    : myLocations;

  // If no location selected, show location picker
  if (!scopedLocation) {
    return (
      <div className="min-h-screen bg-background">
        <div className="fixed inset-0 bg-gradient-to-br from-primary/5 via-background to-background pointer-events-none" />
        <div className="relative max-w-4xl mx-auto p-4 sm:p-6 space-y-6">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" onClick={() => navigate("/")}>
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <div className="flex items-center gap-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-primary/70 shadow-lg">
                <Warehouse className="h-4 w-4 text-primary-foreground" />
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-tight">Stock Manager</h1>
                <p className="text-xs text-muted-foreground">Select a location to manage</p>
              </div>
            </div>
          </div>

          {isLoading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-16 w-full rounded-xl" />
              ))}
            </div>
          ) : (
            <div className="space-y-2">
              {availableLocations.map((loc) => (
                <Card
                  key={loc}
                  className="cursor-pointer transition-all hover:shadow-md hover:border-primary/40"
                  onClick={() => navigate(`/stock-manager?location=${encodeURIComponent(loc)}`)}
                >
                  <CardHeader className="flex flex-row items-center gap-3 p-4">
                    <MapPin className="h-5 w-5 text-primary shrink-0" />
                    <CardTitle className="text-base font-medium">{loc}</CardTitle>
                  </CardHeader>
                </Card>
              ))}
              {availableLocations.length === 0 && !isLoading && (
                <p className="text-sm text-muted-foreground text-center py-8">
                  No locations assigned to your account.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="fixed inset-0 bg-gradient-to-br from-primary/5 via-background to-background pointer-events-none" />
      <div className="relative max-w-4xl mx-auto p-4 sm:p-6 space-y-6">
        {/* Header */}
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate(`/?location=${encodeURIComponent(scopedLocation)}`)}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-primary/70 shadow-lg">
              <Warehouse className="h-4 w-4 text-primary-foreground" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight">Stock Manager</h1>
              <p className="text-xs text-muted-foreground">
                {scopedLocation} — procurement & inventory
              </p>
            </div>
          </div>
        </div>

        {/* Module cards */}
        <div className="grid gap-4 sm:grid-cols-3">
          {modules.map((mod) => (
            <Card
              key={mod.path}
              className="cursor-pointer transition-all hover:shadow-lg hover:border-primary/40 hover:-translate-y-0.5"
              onClick={() => navigate(mod.path + locQuery)}
            >
              <CardHeader className="flex flex-row items-center gap-3 p-5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                  <mod.icon className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <CardTitle className="text-base">{mod.title}</CardTitle>
                  <CardDescription className="text-xs">{mod.description}</CardDescription>
                </div>
              </CardHeader>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
