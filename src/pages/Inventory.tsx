import { Button } from "@/components/ui/button";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, Package } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ProductMappingManager } from "@/components/inventory/ProductMappingManager";
import { ProductManager } from "@/components/inventory/ProductManager";

import { LocationProductManager } from "@/components/inventory/LocationProductManager";
import { DeliveryRequestPanel } from "@/components/inventory/DeliveryRequestPanel";
import { DeliveryExecutionPanel } from "@/components/inventory/DeliveryExecutionPanel";
import { InventoryCountPanel } from "@/components/inventory/InventoryCountPanel";
import { EmployeeCountScreen } from "@/components/inventory/EmployeeCountScreen";
import { RecipeManager } from "@/components/inventory/RecipeManager";
import { MenuItemManager } from "@/components/inventory/MenuItemManager";
import { InventoryCSVImport } from "@/components/purchases/InventoryCSVImport";
import { UnitReviewManager } from "@/components/inventory/UnitReviewManager";
import { ConsumptionCalculator } from "@/components/inventory/ConsumptionCalculator";
import { SharedStorageManager } from "@/components/inventory/SharedStorageManager";
import { useIsAdmin } from "@/hooks/useUserLocations";

export default function Inventory() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const scopedLocation = searchParams.get("location") || undefined;
  const initialTab = searchParams.get("tab") || "count";
  const initialProductId = searchParams.get("product") || undefined;
  const { data: isAdmin } = useIsAdmin();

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
              <Package className="h-4 w-4 text-primary-foreground" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight">Inventory</h1>
              <p className="text-xs text-muted-foreground">Stock, deliveries & reconciliation</p>
            </div>
          </div>
        </div>

        <Tabs defaultValue={initialTab} className="space-y-4">
          <TabsList className="flex-wrap">
            <TabsTrigger value="count">📦 Stock Count</TabsTrigger>
            <TabsTrigger value="requests">📋 Requests</TabsTrigger>
            <TabsTrigger value="delivery">🚚 Delivery</TabsTrigger>
            {isAdmin && <TabsTrigger value="location-products">📍 Location Lists</TabsTrigger>}
            {isAdmin && <TabsTrigger value="legacy-count">📋 Legacy Count</TabsTrigger>}
            {isAdmin && <TabsTrigger value="products">🏷️ Product Master</TabsTrigger>}
            {isAdmin && <TabsTrigger value="mapping">🔗 Product Mapping</TabsTrigger>}
            {isAdmin && <TabsTrigger value="recipes">🍳 Recipes</TabsTrigger>}
            {isAdmin && <TabsTrigger value="menu-items">🍽️ Menu Items</TabsTrigger>}
            {isAdmin && <TabsTrigger value="import">📥 CSV Import</TabsTrigger>}
            {isAdmin && <TabsTrigger value="consumption">📊 Consumption</TabsTrigger>}
            {isAdmin && <TabsTrigger value="units">⚖️ Unit Review</TabsTrigger>}
            {isAdmin && <TabsTrigger value="shared-storage">🏭 Shared Storage</TabsTrigger>}
          </TabsList>

          <TabsContent value="count">
            <EmployeeCountScreen />
          </TabsContent>

          <TabsContent value="requests">
            <DeliveryRequestPanel />
          </TabsContent>

          <TabsContent value="delivery">
            <DeliveryExecutionPanel />
          </TabsContent>

          <TabsContent value="location-products">
            <LocationProductManager initialLocationName={scopedLocation} />
          </TabsContent>

          <TabsContent value="legacy-count">
            <InventoryCountPanel />
          </TabsContent>

          <TabsContent value="products">
            <ProductManager scopedLocationName={scopedLocation} initialProductId={initialProductId} />
          </TabsContent>

          <TabsContent value="mapping">
            <ProductMappingManager />
          </TabsContent>

          <TabsContent value="recipes">
            <RecipeManager />
          </TabsContent>

          <TabsContent value="menu-items">
            <MenuItemManager />
          </TabsContent>

          <TabsContent value="import">
            <InventoryCSVImport />
          </TabsContent>

          <TabsContent value="consumption">
            <ConsumptionCalculator />
          </TabsContent>

          <TabsContent value="units">
            <UnitReviewManager />
          </TabsContent>

          <TabsContent value="shared-storage">
            <SharedStorageManager />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
