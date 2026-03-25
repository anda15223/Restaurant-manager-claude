import { Button } from "@/components/ui/button";
import { useNavigate, useSearchParams, Navigate } from "react-router-dom";
import { ArrowLeft, ShoppingCart, Upload, Loader2 } from "lucide-react";
import { PurchaseForm } from "@/components/purchases/PurchaseForm";
import { PurchaseList } from "@/components/purchases/PurchaseList";
import { QuickAddPurchase } from "@/components/purchases/QuickAddPurchase";
import { SupplierManager } from "@/components/purchases/SupplierManager";
import { RecurringPurchaseManager } from "@/components/purchases/RecurringPurchaseManager";
import { EmailInvoiceSetup } from "@/components/purchases/EmailInvoiceSetup";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useRequireAdmin } from "@/hooks/useRequireAdmin";

export default function Purchases() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const scopedLocation = searchParams.get("location") || undefined;
  const { hasAccess, isLoading: accessLoading } = useRequireAdmin();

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

  return (
    <div className="min-h-screen bg-background">
      <div className="fixed inset-0 bg-gradient-to-br from-primary/5 via-background to-background pointer-events-none" />
      <div className="relative max-w-6xl mx-auto p-4 sm:p-6 space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" onClick={() => navigate(scopedLocation ? `/stock-manager?location=${encodeURIComponent(scopedLocation)}` : "/")}>
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <div className="flex items-center gap-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-primary/70 shadow-lg">
                <ShoppingCart className="h-4 w-4 text-primary-foreground" />
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-tight">Purchases</h1>
                <p className="text-xs text-muted-foreground">
                  {scopedLocation ? `${scopedLocation} — invoices & costs` : "Supplier invoices & costs"}
                </p>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={() => navigate("/purchases/upload" + (scopedLocation ? `?location=${encodeURIComponent(scopedLocation)}` : ""))}
            >
              <Upload className="h-4 w-4" /> Upload Invoice
            </Button>
            <PurchaseForm scopedLocation={scopedLocation} />
          </div>
        </div>

        <Tabs defaultValue="purchases" className="space-y-4">
          <TabsList>
            <TabsTrigger value="purchases">Invoices</TabsTrigger>
            <TabsTrigger value="recurring">Recurring</TabsTrigger>
            <TabsTrigger value="suppliers">Suppliers</TabsTrigger>
            <TabsTrigger value="automation">Automation</TabsTrigger>
          </TabsList>

          <TabsContent value="purchases" className="space-y-4">
            <QuickAddPurchase scopedLocation={scopedLocation} />
            <PurchaseList scopedLocation={scopedLocation} />
          </TabsContent>

          <TabsContent value="recurring" className="space-y-4">
            <RecurringPurchaseManager />
          </TabsContent>

          <TabsContent value="suppliers">
            <SupplierManager />
          </TabsContent>

          <TabsContent value="automation" className="space-y-4">
            <EmailInvoiceSetup />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
