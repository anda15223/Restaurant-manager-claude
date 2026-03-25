import { Button } from "@/components/ui/button";
import { useNavigate, useSearchParams, Navigate } from "react-router-dom";
import { ArrowLeft, BarChart3, Loader2 } from "lucide-react";
import { StockDashboard } from "@/components/inventory/StockDashboard";
import { useRequireAdmin } from "@/hooks/useRequireAdmin";

export default function Stock() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const scopedLocation = searchParams.get("location") || undefined;
  const { hasAccess, isLoading } = useRequireAdmin();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!hasAccess) {
    return <Navigate to="/" replace />;
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="fixed inset-0 bg-gradient-to-br from-primary/5 via-background to-background pointer-events-none" />
      <div className="relative max-w-6xl mx-auto p-4 sm:p-6 space-y-6">
        {/* Header */}
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate(scopedLocation ? `/stock-manager?location=${encodeURIComponent(scopedLocation)}` : "/")}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-primary/70 shadow-lg">
              <BarChart3 className="h-4 w-4 text-primary-foreground" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight">Stock Ledger</h1>
              <p className="text-xs text-muted-foreground">
                {scopedLocation ? `${scopedLocation} — movements & balances` : "Inventory movements & balances"}
              </p>
            </div>
          </div>
        </div>

        <StockDashboard />
      </div>
    </div>
  );
}
