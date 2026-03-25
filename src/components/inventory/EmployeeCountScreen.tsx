import { useState, useEffect, useMemo, useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  CheckCircle, ChevronLeft, ChevronRight, Package, Save, Search,
  Store, Warehouse, ClipboardList, ArrowLeft, Clock, Calendar, PlayCircle,
  BarChart3, RotateCcw, Layers,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useLocationsNew } from "@/hooks/useLocationsNew";
import { useUpsertInventorySnapshot, useInventorySnapshots } from "@/hooks/useInventorySnapshots";
import { useAuth } from "@/hooks/useAuth";
import { useQuery } from "@tanstack/react-query";
import {
  useLocationStorageGroup,
  useStorageZones,
  useSharedStorageProducts,
  useGetOrCreateSharedSession,
  useUpsertSharedCountEntry,
  useSharedCountEntries,
  type StorageZone,
  type SharedCountSession,
} from "@/hooks/useSharedStorage";
import { SharedCountAllocation } from "@/components/inventory/SharedCountAllocation";
import { useProductPackConversions } from "@/hooks/useInvoiceUnits";
import { resolveToBaseUnit, type PackConversionRow } from "@/lib/packConversions";

interface CountableProduct {
  id: string;
  name: string;
  display_name: string | null;
  image_url: string | null;
  base_unit: string | null;
  category: string | null;
  storage_type: string | null;
}

function useActiveProducts(locationId?: string) {
  return useQuery({
    queryKey: ["active_products_for_count", locationId],
    queryFn: async () => {
      if (locationId) {
        const { data, error } = await supabase
          .from("location_products")
          .select("product_id, products:product_id(id, name, display_name, image_url, base_unit, category, storage_type, is_active)")
          .eq("location_id", locationId);
        if (error) throw error;
        return (data || [])
          .map((lp: any) => lp.products)
          .filter((p: any) => p && p.is_active)
          .sort((a: any, b: any) => (a.name || "").localeCompare(b.name || "")) as CountableProduct[];
      }
      const { data, error } = await supabase
        .from("products")
        .select("id, name, display_name, image_url, base_unit, category, storage_type")
        .eq("is_active", true)
        .order("name");
      if (error) throw error;
      return data as CountableProduct[];
    },
  });
}

type Step = "location" | "start" | "zone" | "counting" | "summary" | "allocate";
type Zone = "shop" | "storage";
type ViewMode = "grid" | "single";

// Zone icons for shared storage
const ZONE_ICONS: Record<string, string> = {
  "cage": "🗄️",
  "fridge": "🌡️",
  "freezer": "❄️",
  "dry": "📦",
};

function getZoneIcon(zoneName: string): string {
  const lower = zoneName.toLowerCase();
  for (const [key, icon] of Object.entries(ZONE_ICONS)) {
    if (lower.includes(key)) return icon;
  }
  return "📍";
}

export function EmployeeCountScreen() {
  const [searchParams] = useSearchParams();
  const urlLocation = searchParams.get("location");
  const { data: locations = [] } = useLocationsNew();
  const upsertSnapshot = useUpsertInventorySnapshot();
  const { user } = useAuth();

  const scopedLocation = urlLocation
    ? locations.find((l) => l.name === urlLocation)
    : null;
  const availableLocations = scopedLocation ? [scopedLocation] : locations;

  const [step, setStep] = useState<Step>("location");
  const [locationId, setLocationId] = useState("");
  const [zone, setZone] = useState<Zone | null>(null);
  // Shared storage state
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [sharedSession, setSharedSession] = useState<SharedCountSession | null>(null);

  const effectiveLocationId = locationId || scopedLocation?.id || "";

  // Detect if selected location is in a storage group
  const { data: storageGroupInfo } = useLocationStorageGroup(effectiveLocationId || undefined);
  const isSharedStorage = !!storageGroupInfo?.groupId;
  const { data: storageZones = [] } = useStorageZones(storageGroupInfo?.groupId);

  // For shared storage: union products from all member locations
  const { data: sharedProducts = [] } = useSharedStorageProducts(
    isSharedStorage ? storageGroupInfo.memberLocationIds : undefined
  );

  // For standard: products for single location
  const { data: standardProducts = [] } = useActiveProducts(
    !isSharedStorage ? effectiveLocationId || undefined : undefined
  );

  // Pick the right product list
  const products = isSharedStorage ? sharedProducts : standardProducts;

  // Fetch all pack conversions for unit selection
  const { data: allPackConversions = [] } = useProductPackConversions();

  // Build per-product available units map
  const productUnitsMap = useMemo(() => {
    const map: Record<string, { unit: string; label: string }[]> = {};
    for (const p of products) {
      const baseUnit = (p as any).base_unit || "pcs";
      const units: { unit: string; label: string }[] = [
        { unit: baseUnit, label: baseUnit },
      ];
      const convs = allPackConversions.filter((c: any) => c.product_id === p.id);
      for (const c of convs) {
        if (!units.find(u => u.unit.toLowerCase() === c.normalized_unit.toLowerCase())) {
          units.push({ unit: c.normalized_unit, label: c.normalized_unit });
        }
      }
      map[p.id] = units;
    }
    return map;
  }, [products, allPackConversions]);

  // Get or create session mutation
  const getOrCreateSession = useGetOrCreateSharedSession();
  const upsertSharedEntry = useUpsertSharedCountEntry();

  // Shared count entries for summary
  const { data: sharedEntries = [] } = useSharedCountEntries(
    step === "summary" && sharedSession ? sharedSession.id : undefined
  );

  useEffect(() => {
    if (scopedLocation && !locationId) {
      setLocationId(scopedLocation.id);
      setStep("start");
    }
  }, [scopedLocation, locationId]);

  const [date] = useState(new Date().toISOString().split("T")[0]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  // Dual-unit counts: track separate big-unit and small-unit quantities
  const [dualCounts, setDualCounts] = useState<Record<string, { big: number; small: number }>>({});
  const [selectedUnits, setSelectedUnits] = useState<Record<string, string>>({});
  const [completedProducts, setCompletedProducts] = useState<Set<string>>(new Set());
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [currentIndex, setCurrentIndex] = useState(0);
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedProductIds, setSavedProductIds] = useState<string[]>([]);

  // Build per-product packaging info for dual-unit counting
  const dualUnitInfo = useMemo(() => {
    const info: Record<string, { bigUnit: string; smallUnit: string; multiplier: number } | null> = {};
    for (const p of products) {
      const convs = allPackConversions.filter((c: any) => c.product_id === p.id);
      // Find the inventory unit (smallest non-base packaging)
      // and a bigger packaging that converts to it
      const baseUnit = (p as any).base_unit || "pcs";
      
      // Find the operational/inventory unit (the one that converts to base)
      const inventoryConv = convs.find((c: any) => 
        ["kg", "g", "liter", "ml", "pcs"].includes(c.base_unit.toLowerCase())
      );
      const inventoryUnit = inventoryConv?.normalized_unit || null;
      
      if (inventoryUnit) {
        // Find a bigger packaging that converts to inventory unit
        const biggerConv = convs.find((c: any) => 
          c.base_unit.toLowerCase() === inventoryUnit.toLowerCase() &&
          c.normalized_unit.toLowerCase() !== inventoryUnit.toLowerCase()
        );
        
        if (biggerConv) {
          info[p.id] = {
            bigUnit: biggerConv.normalized_unit,
            smallUnit: inventoryUnit,
            multiplier: biggerConv.quantity_per_pack,
          };
        } else {
          info[p.id] = null;
        }
      } else {
        info[p.id] = null;
      }
    }
    return info;
  }, [products, allPackConversions]);

  const updateCount = (productId: string, value: number) => {
    setCounts((prev) => ({ ...prev, [productId]: value }));
  };

  const updateDualCount = (productId: string, field: "big" | "small", value: number) => {
    setDualCounts((prev) => {
      const current = prev[productId] || { big: 0, small: 0 };
      const updated = { ...current, [field]: value };
      return { ...prev, [productId]: updated };
    });
    // Also update the main counts with the resolved total in small units
    const info = dualUnitInfo[productId];
    if (info) {
      const current = dualCounts[productId] || { big: 0, small: 0 };
      const updatedField = { ...current, [field]: value };
      const totalSmall = updatedField.big * info.multiplier + updatedField.small;
      setCounts((prev) => ({ ...prev, [productId]: totalSmall }));
      // Set selected unit to the small (inventory) unit
      setSelectedUnits((prev) => ({ ...prev, [productId]: info.smallUnit }));
    }
  };

  const { data: summarySnapshots = [] } = useInventorySnapshots(
    step === "summary" && !isSharedStorage ? locationId : undefined,
    step === "summary" && !isSharedStorage ? date : undefined
  );

  const selectedLocation = locations.find((l) => l.id === locationId);
  const selectedStorageZone = storageZones.find((z) => z.id === selectedZoneId);

  const filtered = products.filter(
    (p: any) =>
      ((p as any).display_name || (p as any).name).toLowerCase().includes(search.toLowerCase()) ||
      ((p as any).category || "").toLowerCase().includes(search.toLowerCase())
  );

  const currentProduct = viewMode === "single" ? filtered[currentIndex] : null;
  const displayName = (p: CountableProduct) => p.display_name || p.name;

  const updateUnit = (productId: string, unit: string) => {
    setSelectedUnits((prev) => ({ ...prev, [productId]: unit }));
  };

  /** Get the selected unit for a product (defaults to base_unit) */
  const getSelectedUnit = (productId: string): string => {
    if (selectedUnits[productId]) return selectedUnits[productId];
    const p = products.find((pr: any) => pr.id === productId);
    return (p as any)?.base_unit || "pcs";
  };

  /** Convert counted qty in selected unit → base unit qty */
  const convertToBaseQty = (productId: string, rawQty: number): number => {
    const unit = getSelectedUnit(productId);
    const convs = allPackConversions
      .filter((c: any) => c.product_id === productId)
      .map((c: any) => ({
        normalized_unit: c.normalized_unit,
        base_unit: c.base_unit,
        quantity_per_pack: c.quantity_per_pack,
      })) as PackConversionRow[];
    if (convs.length === 0) return rawQty;
    const result = resolveToBaseUnit(unit, rawQty, convs);
    return result.qty;
  };

  const markCompleted = (productId: string) => {
    if (counts[productId] === undefined || counts[productId] < 0) {
      return toast.error("Enter a valid quantity first");
    }
    setCompletedProducts((prev) => new Set([...prev, productId]));
    if (viewMode === "single" && currentIndex < filtered.length - 1) {
      setCurrentIndex(currentIndex + 1);
    }
  };

  // ── Save: shared vs standard ──
  const handleSaveAll = async () => {
    if (completedProducts.size === 0) return toast.error("Complete at least one product count");

    setSaving(true);
    try {
      if (isSharedStorage && selectedZoneId) {
        // Get or create session for today
        let session = sharedSession;
        if (!session) {
          session = await getOrCreateSession.mutateAsync({
            storage_group_id: storageGroupInfo!.groupId,
            date,
          });
          setSharedSession(session);
        }

        let saved = 0;
        for (const productId of completedProducts) {
          const rawQty = counts[productId];
          if (rawQty === undefined) continue;
          const convertedQty = convertToBaseQty(productId, rawQty);
          await upsertSharedEntry.mutateAsync({
            session_id: session.id,
            storage_zone_id: selectedZoneId,
            product_id: productId,
            quantity: convertedQty,
          });
          saved++;
        }
        toast.success(`${saved} product count(s) saved for ${selectedStorageZone?.name || "zone"}`);
      } else {
        // Standard flow
        if (!locationId || !zone) return toast.error("Missing location or zone");
        let saved = 0;
        for (const productId of completedProducts) {
          const rawQty = counts[productId];
          if (rawQty === undefined) continue;
          const convertedQty = convertToBaseQty(productId, rawQty);
          await upsertSnapshot.mutateAsync({
            location_id: locationId,
            product_id: productId,
            date,
            zone,
            qty: convertedQty,
          });
          saved++;
        }
        toast.success(`${saved} product count(s) saved for ${zone === "shop" ? "Shop" : "Storage"}`);
      }

      setSavedProductIds(Array.from(completedProducts));
      setCounts({});
      setDualCounts({});
      setSelectedUnits({});
      setCompletedProducts(new Set());
      setCurrentIndex(0);
      setStep("summary");
    } catch (err: any) {
      toast.error("Failed to save: " + err.message);
    } finally {
      setSaving(false);
    }
  };

  const resetToStart = () => {
    setCounts({});
    setDualCounts({});
    setSelectedUnits({});
    setCompletedProducts(new Set());
    setCurrentIndex(0);
    setSearch("");
    setViewMode("grid");
    setStep("start");
    setZone(null);
    setSelectedZoneId(null);
  };

  const resetToZone = () => {
    setCounts({});
    setDualCounts({});
    setSelectedUnits({});
    setCompletedProducts(new Set());
    setCurrentIndex(0);
    setSearch("");
    setViewMode("grid");
    setStep("zone");
    setZone(null);
    setSelectedZoneId(null);
  };

  const resetToLocation = () => {
    resetToZone();
    setLocationId("");
    setSharedSession(null);
    setStep("location");
  };

  // ─── STEP 1: Location selection ───
  if (step === "location") {
    return (
      <div className="space-y-4">
        <Card>
          <CardContent className="pt-8 pb-8 space-y-6">
            <div className="text-center space-y-2">
              <ClipboardList className="h-12 w-12 mx-auto text-primary/60" />
              <h2 className="text-xl font-bold">Stock Count</h2>
              <p className="text-sm text-muted-foreground max-w-md mx-auto">
                Select your location and start counting inventory
              </p>
            </div>

            <div className="grid gap-3 max-w-md mx-auto">
              {availableLocations.map((l) => (
                <Button
                  key={l.id}
                  variant="outline"
                  className="h-14 text-base justify-start gap-3"
                  onClick={() => {
                    setLocationId(l.id);
                    setStep("start");
                  }}
                >
                  <Store className="h-5 w-5 text-primary" />
                  {l.name}
                </Button>
              ))}
              {availableLocations.length === 0 && (
                <p className="text-center text-muted-foreground text-sm py-4">
                  No locations assigned to your account.
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  // ─── STEP 1.5: Start screen ───
  if (step === "start") {
    const now = new Date();
    const formattedDate = now.toLocaleDateString("en-GB", {
      weekday: "long", day: "numeric", month: "long", year: "numeric",
    });
    const formattedTime = now.toLocaleTimeString("en-GB", {
      hour: "2-digit", minute: "2-digit",
    });

    return (
      <div className="space-y-4">
        <Button variant="ghost" size="sm" onClick={resetToLocation}>
          <ArrowLeft className="h-4 w-4 mr-1" /> Change location
        </Button>

        <Card>
          <CardContent className="pt-12 pb-12 space-y-8">
            <div className="text-center space-y-3">
              <h2 className="text-2xl font-bold">{selectedLocation?.name}</h2>
              {isSharedStorage && (
                <Badge variant="secondary" className="gap-1">
                  <Layers className="h-3 w-3" />
                  Shared Storage: {storageGroupInfo?.groupName}
                </Badge>
              )}
              <div className="flex items-center justify-center gap-2 text-muted-foreground">
                <Calendar className="h-4 w-4" />
                <span className="text-sm">{formattedDate}</span>
              </div>
              <div className="flex items-center justify-center gap-2 text-muted-foreground">
                <Clock className="h-4 w-4" />
                <span className="text-sm">{formattedTime}</span>
              </div>
              {isSharedStorage && (
                <p className="text-sm text-muted-foreground max-w-sm mx-auto">
                  This location shares physical storage with{" "}
                  {storageGroupInfo?.members
                    .filter((m) => m.locationId !== effectiveLocationId)
                    .map((m) => m.locationName)
                    .join(", ")}
                  . You'll count by storage zone.
                </p>
              )}
            </div>

            <div className="flex justify-center">
              <Button
                size="lg"
                className="h-16 px-10 text-xl gap-3 rounded-2xl shadow-lg"
                onClick={() => setStep("zone")}
              >
                <PlayCircle className="h-7 w-7" />
                Start Stock Count
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  // ─── STEP 2: Zone selection ───
  if (step === "zone") {
    // Shared storage: show configured storage zones
    if (isSharedStorage) {
      return (
        <div className="space-y-4">
          <Button variant="ghost" size="sm" onClick={resetToStart}>
            <ArrowLeft className="h-4 w-4 mr-1" /> Back
          </Button>

          <Card>
            <CardContent className="pt-8 pb-8 space-y-6">
              <div className="text-center space-y-2">
                <h2 className="text-xl font-bold">{storageGroupInfo?.groupName}</h2>
                <p className="text-sm text-muted-foreground">
                  Which storage zone are you counting?
                </p>
              </div>

              {storageZones.length === 0 ? (
                <div className="text-center py-8">
                  <Layers className="h-10 w-10 mx-auto text-muted-foreground/50 mb-3" />
                  <p className="text-sm text-muted-foreground">
                    No storage zones configured yet. Go to Inventory → Shared Storage to add zones.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-4 max-w-lg mx-auto">
                  {storageZones.map((sz) => (
                    <Card
                      key={sz.id}
                      className="cursor-pointer hover:ring-2 hover:ring-primary/50 transition-all"
                      onClick={() => {
                        setSelectedZoneId(sz.id);
                        setStep("counting");
                      }}
                    >
                      <CardContent className="pt-6 pb-6 flex flex-col items-center gap-3">
                        <div className="h-16 w-16 rounded-2xl bg-primary/10 flex items-center justify-center text-3xl">
                          {getZoneIcon(sz.name)}
                        </div>
                        <h3 className="text-base font-semibold text-center">{sz.name}</h3>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      );
    }

    // Standard: Shop / Storage
    return (
      <div className="space-y-4">
        <Button variant="ghost" size="sm" onClick={resetToStart}>
          <ArrowLeft className="h-4 w-4 mr-1" /> Back
        </Button>

        <Card>
          <CardContent className="pt-8 pb-8 space-y-6">
            <div className="text-center space-y-2">
              <h2 className="text-xl font-bold">{selectedLocation?.name}</h2>
              <p className="text-sm text-muted-foreground">
                Where are you counting?
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-lg mx-auto">
              <Card
                className="cursor-pointer hover:ring-2 hover:ring-primary/50 transition-all"
                onClick={() => { setZone("shop"); setStep("counting"); }}
              >
                <CardContent className="pt-8 pb-8 flex flex-col items-center gap-4">
                  <div className="h-20 w-20 rounded-2xl bg-primary/10 flex items-center justify-center">
                    <Store className="h-10 w-10 text-primary" />
                  </div>
                  <div className="text-center">
                    <h3 className="text-lg font-semibold">In the Shop</h3>
                    <p className="text-sm text-muted-foreground mt-1">
                      Count products on the restaurant floor
                    </p>
                  </div>
                </CardContent>
              </Card>

              <Card
                className="cursor-pointer hover:ring-2 hover:ring-primary/50 transition-all"
                onClick={() => { setZone("storage"); setStep("counting"); }}
              >
                <CardContent className="pt-8 pb-8 flex flex-col items-center gap-4">
                  <div className="h-20 w-20 rounded-2xl bg-accent/50 flex items-center justify-center">
                    <Warehouse className="h-10 w-10 text-accent-foreground" />
                  </div>
                  <div className="text-center">
                    <h3 className="text-lg font-semibold">In Storage</h3>
                    <p className="text-sm text-muted-foreground mt-1">
                      Count products in the back storage area
                    </p>
                  </div>
                </CardContent>
              </Card>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  // ─── STEP: Allocate shared count ───
  if (step === "allocate" && isSharedStorage && sharedSession && storageGroupInfo) {
    return (
      <SharedCountAllocation
        session={sharedSession}
        groupName={storageGroupInfo.groupName}
        members={storageGroupInfo.members}
        onDone={resetToStart}
        onBack={() => setStep("summary")}
      />
    );
  }

  // ─── STEP: Summary after save ───
  if (step === "summary") {
    if (isSharedStorage && sharedSession) {
      // Group entries by zone for display
      const entriesByZone = sharedEntries
        .filter((e) => savedProductIds.includes(e.product_id))
        .reduce((acc, e) => {
          const zoneName = e.storage_zones?.name || "Unknown";
          if (!acc[zoneName]) acc[zoneName] = [];
          acc[zoneName].push(e);
          return acc;
        }, {} as Record<string, typeof sharedEntries>);

      return (
        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center gap-2">
                <BarChart3 className="h-5 w-5 text-primary" />
                <CardTitle className="text-lg">Count Summary</CardTitle>
              </div>
              <p className="text-sm text-muted-foreground">
                {storageGroupInfo?.groupName} — {selectedStorageZone?.name} — {date}
              </p>
            </CardHeader>
            <CardContent>
              {Object.entries(entriesByZone).map(([zoneName, entries]) => (
                <div key={zoneName} className="mb-4">
                  <h4 className="text-sm font-medium mb-2">{getZoneIcon(zoneName)} {zoneName}</h4>
                  <div className="rounded-md border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Product</TableHead>
                          <TableHead className="text-right">Quantity</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {entries.sort((a, b) => (a.products?.name || "").localeCompare(b.products?.name || "")).map((e) => (
                          <TableRow key={e.id}>
                            <TableCell className="font-medium">
                              {e.products?.display_name || e.products?.name || "Unknown"}
                            </TableCell>
                            <TableCell className="text-right font-semibold">{Number(e.quantity)}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              ))}
              {Object.keys(entriesByZone).length === 0 && (
                <p className="text-center text-muted-foreground py-6">Loading summary…</p>
              )}
            </CardContent>
          </Card>

          <div className="flex gap-3">
            <Button variant="outline" className="flex-1" onClick={resetToZone}>
              <RotateCcw className="h-4 w-4 mr-2" />
              Count Another Zone
            </Button>
            <Button className="flex-1" onClick={() => setStep("allocate")}>
              <Layers className="h-4 w-4 mr-2" />
              Allocate Stock
            </Button>
          </div>
        </div>
      );
    }

    // Standard summary
    const summaryProducts = summarySnapshots
      .filter((s) => savedProductIds.includes(s.product_id))
      .sort((a, b) => ((a.products?.name || "") > (b.products?.name || "") ? 1 : -1));

    return (
      <div className="space-y-4">
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-5 w-5 text-primary" />
              <CardTitle className="text-lg">Count Summary</CardTitle>
            </div>
            <p className="text-sm text-muted-foreground">
              {selectedLocation?.name} — {zone === "shop" ? "Shop" : "Storage"} count saved for {date}
            </p>
          </CardHeader>
          <CardContent>
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Product</TableHead>
                    <TableHead className="text-right">🏪 Shop</TableHead>
                    <TableHead className="text-right">📦 Storage</TableHead>
                    <TableHead className="text-right font-semibold">Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {summaryProducts.map((s) => (
                    <TableRow key={s.id}>
                      <TableCell className="font-medium">{s.products?.name || "Unknown"}</TableCell>
                      <TableCell className="text-right">{Number(s.restaurant_qty || 0)}</TableCell>
                      <TableCell className="text-right">{Number(s.storage_qty || 0)}</TableCell>
                      <TableCell className="text-right font-semibold">{Number(s.quantity)}</TableCell>
                    </TableRow>
                  ))}
                  {summaryProducts.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={4} className="text-center text-muted-foreground py-6">
                        Loading summary…
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>

        <div className="flex gap-3">
          <Button variant="outline" className="flex-1" onClick={resetToZone}>
            <RotateCcw className="h-4 w-4 mr-2" />
            Count Another Zone
          </Button>
          <Button className="flex-1" onClick={resetToStart}>
            <CheckCircle className="h-4 w-4 mr-2" />
            Done
          </Button>
        </div>
      </div>
    );
  }

  // ─── Counting header info ───
  const zoneLabel = isSharedStorage
    ? `${storageGroupInfo?.groupName} — ${selectedStorageZone?.name}`
    : `${selectedLocation?.name} — ${zone === "shop" ? "Shop" : "Storage"}`;

  const ZoneIcon = isSharedStorage ? Layers : zone === "shop" ? Store : Warehouse;

  // ─── Single card view ───
  if (viewMode === "single" && currentProduct) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <Button variant="ghost" size="sm" onClick={() => setViewMode("grid")}>
            <ArrowLeft className="h-4 w-4 mr-1" /> Back to list
          </Button>
          <Badge variant="secondary">
            {currentIndex + 1} / {filtered.length}
          </Badge>
          <Badge variant="outline">
            {completedProducts.size} counted
          </Badge>
        </div>

        <Card className="overflow-hidden">
          <div className="aspect-square relative bg-muted max-h-[50vh]">
            {currentProduct.image_url ? (
              <img
                src={currentProduct.image_url}
                alt={displayName(currentProduct)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center gap-2">
                <Package className="h-16 w-16 text-muted-foreground/50" />
                <span className="text-sm text-muted-foreground">No image</span>
              </div>
            )}
            {completedProducts.has(currentProduct.id) && (
              <div className="absolute top-3 right-3 bg-primary text-primary-foreground rounded-full p-1.5">
                <CheckCircle className="h-5 w-5" />
              </div>
            )}
          </div>
          <CardContent className="p-6 space-y-4">
            <div>
              <h2 className="text-2xl font-bold">{displayName(currentProduct)}</h2>
              <div className="flex gap-2 mt-1">
                {currentProduct.category && (
                  <Badge variant="secondary">{currentProduct.category}</Badge>
                )}
              </div>
            </div>

            {/* Dual-unit or single-unit input */}
            {dualUnitInfo[currentProduct.id] ? (
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <Input
                    type="number"
                    inputMode="numeric"
                    placeholder="0"
                    className="text-2xl h-14 text-center font-mono flex-1"
                    value={dualCounts[currentProduct.id]?.big ?? ""}
                    onChange={(e) => updateDualCount(currentProduct.id, "big", Number(e.target.value))}
                    autoFocus
                  />
                  <span className="text-lg font-semibold text-muted-foreground min-w-[60px]">
                    {dualUnitInfo[currentProduct.id]!.bigUnit}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <Input
                    type="number"
                    inputMode="numeric"
                    placeholder="0"
                    className="text-2xl h-14 text-center font-mono flex-1"
                    value={dualCounts[currentProduct.id]?.small ?? ""}
                    onChange={(e) => updateDualCount(currentProduct.id, "small", Number(e.target.value))}
                  />
                  <span className="text-lg font-semibold text-muted-foreground min-w-[60px]">
                    {dualUnitInfo[currentProduct.id]!.smallUnit}
                  </span>
                </div>
                {(dualCounts[currentProduct.id]?.big || dualCounts[currentProduct.id]?.small) ? (
                  <p className="text-sm text-muted-foreground text-center">
                    = {counts[currentProduct.id] || 0} {dualUnitInfo[currentProduct.id]!.smallUnit} total
                  </p>
                ) : null}
                <Button
                  size="lg"
                  className="h-14 px-6 w-full"
                  onClick={() => markCompleted(currentProduct.id)}
                  variant={completedProducts.has(currentProduct.id) ? "secondary" : "default"}
                >
                  <CheckCircle className="h-5 w-5 mr-2" /> Confirm
                </Button>
              </div>
            ) : (
              <>
                {/* Unit selector for single card */}
                {(productUnitsMap[currentProduct.id]?.length || 0) > 1 ? (
                  <Select
                    value={getSelectedUnit(currentProduct.id)}
                    onValueChange={(v) => updateUnit(currentProduct.id, v)}
                  >
                    <SelectTrigger className="h-10">
                      <SelectValue placeholder="Count unit" />
                    </SelectTrigger>
                    <SelectContent>
                      {productUnitsMap[currentProduct.id]?.map((u) => (
                        <SelectItem key={u.unit} value={u.unit}>
                          {u.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  currentProduct.base_unit && (
                    <Badge variant="outline">{currentProduct.base_unit}</Badge>
                  )
                )}

                <div className="flex items-center gap-3">
                  <Input
                    type="number"
                    inputMode="decimal"
                    placeholder="Enter quantity..."
                    className="text-2xl h-14 text-center font-mono"
                    value={counts[currentProduct.id] ?? ""}
                    onChange={(e) => updateCount(currentProduct.id, Number(e.target.value))}
                    autoFocus
                  />
                  <Button
                    size="lg"
                    className="h-14 px-6"
                    onClick={() => markCompleted(currentProduct.id)}
                    variant={completedProducts.has(currentProduct.id) ? "secondary" : "default"}
                  >
                    <CheckCircle className="h-5 w-5" />
                  </Button>
                </div>
              </>
            )}
          </CardContent>
        </Card>

        <div className="flex justify-between">
          <Button
            variant="outline"
            onClick={() => setCurrentIndex(Math.max(0, currentIndex - 1))}
            disabled={currentIndex === 0}
          >
            <ChevronLeft className="h-4 w-4 mr-1" /> Previous
          </Button>
          <Button
            variant="outline"
            onClick={() => setCurrentIndex(Math.min(filtered.length - 1, currentIndex + 1))}
            disabled={currentIndex >= filtered.length - 1}
          >
            Next <ChevronRight className="h-4 w-4 ml-1" />
          </Button>
        </div>

        {completedProducts.size > 0 && (
          <Button className="w-full h-12 text-lg" onClick={handleSaveAll} disabled={saving}>
            <Save className="h-5 w-5 mr-2" />
            Save {completedProducts.size} Count{completedProducts.size > 1 ? "s" : ""}
          </Button>
        )}
      </div>
    );
  }

  // ─── Grid view ───
  return (
    <div className="space-y-4">
      {/* Header bar */}
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="sm" onClick={resetToZone}>
          <ArrowLeft className="h-4 w-4 mr-1" /> Back
        </Button>
        <div className="flex items-center gap-2">
          <ZoneIcon className="h-4 w-4 text-primary" />
          <span className="font-medium text-sm">{zoneLabel}</span>
        </div>
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Search products..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9"
        />
      </div>

      {/* Progress */}
      <div className="flex items-center justify-between px-1">
        <p className="text-sm text-muted-foreground">
          {completedProducts.size} of {filtered.length} products counted
        </p>
        {filtered.length > 0 && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => { setCurrentIndex(0); setViewMode("single"); }}
          >
            📱 Card View
          </Button>
        )}
      </div>

      {/* Product Grid — grouped by storage type */}
      {(() => {
        const STORAGE_ORDER = ["Fridge", "Freezer", "Dry Storage"];
        const STORAGE_ICONS: Record<string, string> = {
          "Fridge": "🌡️",
          "Freezer": "❄️",
          "Dry Storage": "📦",
        };
        const grouped: Record<string, typeof filtered> = {};
        for (const p of filtered) {
          const st = (p as any).storage_type || "Uncategorized";
          if (!grouped[st]) grouped[st] = [];
          grouped[st].push(p);
        }
        const sortedKeys = Object.keys(grouped).sort((a, b) => {
          const ai = STORAGE_ORDER.indexOf(a);
          const bi = STORAGE_ORDER.indexOf(b);
          return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
        });

        return sortedKeys.map((storageType) => (
          <div key={storageType} className="space-y-2">
            <h3 className="text-sm font-semibold text-muted-foreground flex items-center gap-1.5 px-1 pt-2">
              <span>{STORAGE_ICONS[storageType] || "📋"}</span>
              {storageType}
              <Badge variant="outline" className="ml-auto text-xs font-normal">
                {grouped[storageType].filter((p: any) => completedProducts.has(p.id)).length}/{grouped[storageType].length}
              </Badge>
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {grouped[storageType].map((p: any) => {
                const isCompleted = completedProducts.has(p.id);
                return (
                  <Card
                    key={p.id}
                    className={`overflow-hidden transition-all ${
                      isCompleted ? "ring-2 ring-primary/50 bg-primary/5" : ""
                    }`}
                  >
                    <div className="aspect-square relative bg-muted">
                      {p.image_url ? (
                        <img
                          src={p.image_url}
                          alt={displayName(p)}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <Package className="h-8 w-8 text-muted-foreground/40" />
                        </div>
                      )}
                      {isCompleted && (
                        <div className="absolute top-2 right-2 bg-primary text-primary-foreground rounded-full p-1">
                          <CheckCircle className="h-4 w-4" />
                        </div>
                      )}
                    </div>
                    <CardContent className="p-3 space-y-2">
                      <p className="font-medium text-sm leading-tight line-clamp-2">
                        {displayName(p)}
                      </p>
                      {dualUnitInfo[p.id] ? (
                        <>
                          <div className="flex gap-1.5 items-center">
                            <Input
                              type="number"
                              inputMode="numeric"
                              placeholder="0"
                              className="h-9 text-center font-mono text-sm flex-1"
                              value={dualCounts[p.id]?.big ?? ""}
                              onChange={(e) => updateDualCount(p.id, "big", Number(e.target.value))}
                            />
                            <span className="text-xs font-medium text-muted-foreground whitespace-nowrap">{dualUnitInfo[p.id]!.bigUnit}</span>
                          </div>
                          <div className="flex gap-1.5 items-center">
                            <Input
                              type="number"
                              inputMode="numeric"
                              placeholder="0"
                              className="h-9 text-center font-mono text-sm flex-1"
                              value={dualCounts[p.id]?.small ?? ""}
                              onChange={(e) => updateDualCount(p.id, "small", Number(e.target.value))}
                            />
                            <span className="text-xs font-medium text-muted-foreground whitespace-nowrap">{dualUnitInfo[p.id]!.smallUnit}</span>
                            <Button
                              size="sm"
                              className="h-9 px-2"
                              variant={isCompleted ? "secondary" : "default"}
                              onClick={() => markCompleted(p.id)}
                            >
                              <CheckCircle className="h-4 w-4" />
                            </Button>
                          </div>
                          {(dualCounts[p.id]?.big || dualCounts[p.id]?.small) ? (
                            <p className="text-[10px] text-muted-foreground text-center">
                              = {counts[p.id] || 0} {dualUnitInfo[p.id]!.smallUnit}
                            </p>
                          ) : null}
                        </>
                      ) : (
                        <>
                          {(productUnitsMap[p.id]?.length || 0) > 1 ? (
                            <Select
                              value={getSelectedUnit(p.id)}
                              onValueChange={(v) => updateUnit(p.id, v)}
                            >
                              <SelectTrigger className="h-7 text-xs">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {productUnitsMap[p.id]?.map((u) => (
                                  <SelectItem key={u.unit} value={u.unit}>
                                    {u.label}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          ) : (
                            p.base_unit && (
                              <Badge variant="outline" className="text-xs">{p.base_unit}</Badge>
                            )
                          )}
                          <div className="flex gap-1.5">
                            <Input
                              type="number"
                              inputMode="decimal"
                              placeholder="Qty"
                              className="h-9 text-center font-mono text-sm"
                              value={counts[p.id] ?? ""}
                              onChange={(e) => updateCount(p.id, Number(e.target.value))}
                            />
                            <Button
                              size="sm"
                              className="h-9 px-2"
                              variant={isCompleted ? "secondary" : "default"}
                              onClick={() => markCompleted(p.id)}
                            >
                              <CheckCircle className="h-4 w-4" />
                            </Button>
                          </div>
                        </>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </div>
        ));
      })()}

      {/* Save Button */}
      {completedProducts.size > 0 && (
        <div className="sticky bottom-4">
          <Button
            className="w-full h-12 text-lg shadow-lg"
            onClick={handleSaveAll}
            disabled={saving}
          >
            <Save className="h-5 w-5 mr-2" />
            Save {completedProducts.size} Count{completedProducts.size > 1 ? "s" : ""}
          </Button>
        </div>
      )}
    </div>
  );
}
