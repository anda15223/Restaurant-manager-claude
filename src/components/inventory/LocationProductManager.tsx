import { useState, useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Checkbox } from "@/components/ui/checkbox";
import { MapPin, Search, Plus, Trash2, Check } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

function useAllLocations() {
  return useQuery({
    queryKey: ["locations_all"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("locations")
        .select("id, name, type")
        .eq("is_active", true)
        .order("name");
      if (error) throw error;
      return data;
    },
  });
}

function useAllProducts() {
  return useQuery({
    queryKey: ["products_all_for_location_mgmt"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("products")
        .select("id, name, display_name, is_active")
        .order("name");
      if (error) throw error;
      return data;
    },
  });
}

function useLocationProducts(locationId: string | null) {
  return useQuery({
    queryKey: ["location_products_for_mgmt", locationId],
    queryFn: async () => {
      if (!locationId) return [];
      const { data, error } = await supabase
        .from("location_products")
        .select("id, product_id")
        .eq("location_id", locationId);
      if (error) throw error;
      return data;
    },
    enabled: !!locationId,
  });
}

export function LocationProductManager({ initialLocationName }: { initialLocationName?: string }) {
  const queryClient = useQueryClient();
  const { data: locations = [] } = useAllLocations();
  const { data: allProducts = [] } = useAllProducts();

  // Resolve initial location
  const initialLoc = locations.find((l) => l.name === initialLocationName);
  const [selectedLocationId, setSelectedLocationId] = useState<string | null>(null);
  const effectiveLocationId = selectedLocationId || initialLoc?.id || null;

  const { data: linkedProducts = [] } = useLocationProducts(effectiveLocationId);
  const [search, setSearch] = useState("");
  const [addMode, setAddMode] = useState(false);
  const [selectedToAdd, setSelectedToAdd] = useState<Set<string>>(new Set());

  const linkedProductIds = useMemo(() => new Set(linkedProducts.map((lp) => lp.product_id)), [linkedProducts]);

  const linkedList = useMemo(
    () =>
      allProducts
        .filter((p) => linkedProductIds.has(p.id))
        .filter(
          (p) =>
            !search ||
            p.name.toLowerCase().includes(search.toLowerCase()) ||
            (p.display_name || "").toLowerCase().includes(search.toLowerCase())
        ),
    [allProducts, linkedProductIds, search]
  );

  const unlinkedList = useMemo(
    () =>
      allProducts
        .filter((p) => !linkedProductIds.has(p.id) && p.is_active)
        .filter(
          (p) =>
            !search ||
            p.name.toLowerCase().includes(search.toLowerCase()) ||
            (p.display_name || "").toLowerCase().includes(search.toLowerCase())
        ),
    [allProducts, linkedProductIds, search]
  );

  const addMutation = useMutation({
    mutationFn: async (productIds: string[]) => {
      if (!effectiveLocationId) throw new Error("No location selected");
      const inserts = productIds.map((pid) => ({
        location_id: effectiveLocationId,
        product_id: pid,
      }));
      const { error } = await supabase
        .from("location_products")
        .upsert(inserts, { onConflict: "location_id,product_id" });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["location_products_for_mgmt"] });
      queryClient.invalidateQueries({ queryKey: ["products_with_details"] });
      queryClient.invalidateQueries({ queryKey: ["active_products_for_count"] });
      setSelectedToAdd(new Set());
      setAddMode(false);
      toast.success("Products added to location");
    },
    onError: (err: any) => toast.error(err.message),
  });

  const removeMutation = useMutation({
    mutationFn: async (productId: string) => {
      if (!effectiveLocationId) throw new Error("No location selected");
      const { error } = await supabase
        .from("location_products")
        .delete()
        .eq("location_id", effectiveLocationId)
        .eq("product_id", productId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["location_products_for_mgmt"] });
      queryClient.invalidateQueries({ queryKey: ["products_with_details"] });
      queryClient.invalidateQueries({ queryKey: ["active_products_for_count"] });
      toast.success("Product removed from location");
    },
    onError: (err: any) => toast.error(err.message),
  });

  const selectedLocationName = locations.find((l) => l.id === effectiveLocationId)?.name || "—";

  const toggleSelectAll = () => {
    if (selectedToAdd.size === unlinkedList.length) {
      setSelectedToAdd(new Set());
    } else {
      setSelectedToAdd(new Set(unlinkedList.map((p) => p.id)));
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <MapPin className="h-5 w-5" />
          Location Product List
          {effectiveLocationId && (
            <Badge variant="secondary">{linkedProducts.length} products</Badge>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Manage which products appear in each location's inventory count and product list.
        </p>

        {/* Location selector */}
        <Select
          value={effectiveLocationId || ""}
          onValueChange={(v) => {
            setSelectedLocationId(v);
            setAddMode(false);
            setSelectedToAdd(new Set());
          }}
        >
          <SelectTrigger className="w-full sm:w-[300px]">
            <SelectValue placeholder="Select a location…" />
          </SelectTrigger>
          <SelectContent>
            {locations.map((loc) => (
              <SelectItem key={loc.id} value={loc.id}>
                {loc.name} {loc.type === "warehouse" ? "📦" : "🏪"}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {effectiveLocationId && (
          <>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search products..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-9"
                />
              </div>
              <Button
                variant={addMode ? "default" : "outline"}
                size="sm"
                onClick={() => {
                  setAddMode(!addMode);
                  setSelectedToAdd(new Set());
                }}
              >
                <Plus className="h-4 w-4 mr-1" />
                {addMode ? "Cancel" : "Add Products"}
              </Button>
            </div>

            {addMode ? (
              /* ── Add products view ── */
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium">
                    Select products to add to <span className="text-primary">{selectedLocationName}</span>
                  </p>
                  {selectedToAdd.size > 0 && (
                    <Button
                      size="sm"
                      onClick={() => addMutation.mutate([...selectedToAdd])}
                      disabled={addMutation.isPending}
                    >
                      <Check className="h-4 w-4 mr-1" />
                      Add {selectedToAdd.size} product{selectedToAdd.size !== 1 ? "s" : ""}
                    </Button>
                  )}
                </div>
                {unlinkedList.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-4 text-center">
                    {search ? "No matching unlinked products found." : "All products are already linked to this location."}
                  </p>
                ) : (
                  <div className="border rounded-md max-h-[400px] overflow-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="w-10 p-2">
                            <Checkbox
                              checked={selectedToAdd.size === unlinkedList.length && unlinkedList.length > 0}
                              onCheckedChange={toggleSelectAll}
                            />
                          </TableHead>
                          <TableHead className="p-2 text-xs">Product</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {unlinkedList.map((p) => (
                          <TableRow key={p.id} className="cursor-pointer hover:bg-muted/50" onClick={() => {
                            setSelectedToAdd((prev) => {
                              const next = new Set(prev);
                              if (next.has(p.id)) next.delete(p.id);
                              else next.add(p.id);
                              return next;
                            });
                          }}>
                            <TableCell className="p-2">
                              <Checkbox
                                checked={selectedToAdd.has(p.id)}
                                onCheckedChange={() => {
                                  setSelectedToAdd((prev) => {
                                    const next = new Set(prev);
                                    if (next.has(p.id)) next.delete(p.id);
                                    else next.add(p.id);
                                    return next;
                                  });
                                }}
                              />
                            </TableCell>
                            <TableCell className="p-2">
                              <p className="text-sm font-medium">{p.display_name || p.name}</p>
                              {p.display_name && <p className="text-xs text-muted-foreground">{p.name}</p>}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </div>
            ) : (
              /* ── Current linked products ── */
              <>
                {linkedList.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-4 text-center">
                    {search ? "No matching products." : "No products linked to this location yet. Use \"Add Products\" to assign some."}
                  </p>
                ) : (
                  <div className="border rounded-md max-h-[500px] overflow-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="p-2 text-xs">Product</TableHead>
                          <TableHead className="p-2 text-xs w-10"></TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {linkedList.map((p) => (
                          <TableRow key={p.id}>
                            <TableCell className="p-2">
                              <p className="text-sm font-medium">{p.display_name || p.name}</p>
                              {p.display_name && <p className="text-xs text-muted-foreground">{p.name}</p>}
                            </TableCell>
                            <TableCell className="p-2">
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-destructive hover:text-destructive"
                                onClick={() => removeMutation.mutate(p.id)}
                                disabled={removeMutation.isPending}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
