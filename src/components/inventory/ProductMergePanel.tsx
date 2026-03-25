import { useState, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Search, GitMerge, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";

interface Product {
  id: string;
  name: string;
  display_name: string | null;
  supplier_code: string | null;
  base_unit: string | null;
  is_active: boolean;
}

interface ProductMergePanelProps {
  currentProduct: Product;
  onMerged: () => void;
}

export function ProductMergePanel({ currentProduct, onMerged }: ProductMergePanelProps) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [keeperId, setKeeperId] = useState<string>("");
  const [merging, setMerging] = useState(false);
  const [codeChoice, setCodeChoice] = useState<string>("keeper");

  const { data: allProducts = [] } = useQuery({
    queryKey: ["products_for_merge"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("products")
        .select("id, name, display_name, supplier_code, base_unit, is_active")
        .eq("is_active", true)
        .order("name");
      if (error) throw error;
      return data as Product[];
    },
  });

  const candidates = useMemo(() => {
    if (!search || search.length < 2) return [];
    const q = search.toLowerCase();
    return allProducts
      .filter(p => p.id !== currentProduct.id)
      .filter(p =>
        p.name.toLowerCase().includes(q) ||
        (p.display_name || "").toLowerCase().includes(q) ||
        (p.supplier_code || "").toLowerCase().includes(q)
      )
      .slice(0, 10);
  }, [allProducts, search, currentProduct.id]);

  const handleMerge = async () => {
    if (!selectedProduct || !keeperId) return;
    setMerging(true);
    try {
      const loserId = keeperId === currentProduct.id ? selectedProduct.id : currentProduct.id;

      // If user wants to keep the loser's supplier code on the keeper, update it first
      if (codeChoice === "loser") {
        const loserProduct = keeperId === currentProduct.id ? selectedProduct : currentProduct;
        if (loserProduct.supplier_code) {
          const { error: codeErr } = await supabase
            .from("products")
            .update({ supplier_code: loserProduct.supplier_code })
            .eq("id", keeperId);
          if (codeErr) throw codeErr;
        }
      }

      const { error } = await supabase.rpc("merge_products", {
        _keeper_id: keeperId,
        _loser_id: loserId,
      });
      if (error) throw error;

      toast.success("Products merged successfully!");
      queryClient.invalidateQueries({ queryKey: ["products_with_details"] });
      queryClient.invalidateQueries({ queryKey: ["products"] });
      queryClient.invalidateQueries({ queryKey: ["products_for_merge"] });
      onMerged();
    } catch (err: any) {
      toast.error("Merge failed: " + err.message);
    } finally {
      setMerging(false);
    }
  };

  const keeperProduct = keeperId === currentProduct.id ? currentProduct : selectedProduct;
  const loserProduct = keeperId === currentProduct.id ? selectedProduct : currentProduct;

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-yellow-500/30 bg-yellow-500/5 p-3">
        <div className="flex items-start gap-2">
          <AlertTriangle className="h-4 w-4 text-yellow-600 mt-0.5 shrink-0" />
          <p className="text-sm text-muted-foreground">
            Merge another product into this one (or vice versa). All purchase history, aliases, movements, and recipes will be transferred. The "loser" product will be deactivated. <strong>This cannot be undone.</strong>
          </p>
        </div>
      </div>

      {/* Current product summary */}
      <div className="rounded-lg border p-3 bg-muted/30">
        <Label className="text-xs text-muted-foreground">Current product</Label>
        <p className="font-medium text-sm mt-1">{currentProduct.display_name || currentProduct.name}</p>
        <div className="flex gap-2 mt-1">
          {currentProduct.supplier_code && (
            <Badge variant="outline" className="font-mono text-xs">#{currentProduct.supplier_code}</Badge>
          )}
          {currentProduct.base_unit && (
            <Badge variant="secondary" className="text-xs">{currentProduct.base_unit}</Badge>
          )}
        </div>
      </div>

      {/* Search for merge target */}
      <div className="space-y-2">
        <Label>Find product to merge with</Label>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search by name or supplier code..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setSelectedProduct(null); setKeeperId(""); }}
            className="pl-9"
          />
        </div>

        {/* Search results */}
        {!selectedProduct && candidates.length > 0 && (
          <div className="border rounded-md max-h-[200px] overflow-auto">
            {candidates.map(p => (
              <div
                key={p.id}
                className="flex items-center justify-between p-2.5 hover:bg-muted/50 cursor-pointer border-b last:border-b-0 transition-colors"
                onClick={() => {
                  setSelectedProduct(p);
                  setKeeperId(currentProduct.id);
                  setCodeChoice("keeper");
                  setSearch("");
                }}
              >
                <div>
                  <p className="text-sm font-medium">{p.display_name || p.name}</p>
                  {p.display_name && <p className="text-xs text-muted-foreground">{p.name}</p>}
                </div>
                <div className="flex gap-1">
                  {p.supplier_code && (
                    <Badge variant="outline" className="font-mono text-xs">#{p.supplier_code}</Badge>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
        {!selectedProduct && search.length >= 2 && candidates.length === 0 && (
          <p className="text-sm text-muted-foreground text-center py-3">No matching products found.</p>
        )}
      </div>

      {/* Selected product + merge options */}
      {selectedProduct && (
        <div className="space-y-4">
          <div className="rounded-lg border p-3 bg-primary/5 border-primary/30">
            <div className="flex items-center justify-between">
              <div>
                <Label className="text-xs text-muted-foreground">Merge target</Label>
                <p className="font-medium text-sm mt-1">{selectedProduct.display_name || selectedProduct.name}</p>
                <div className="flex gap-2 mt-1">
                  {selectedProduct.supplier_code && (
                    <Badge variant="outline" className="font-mono text-xs">#{selectedProduct.supplier_code}</Badge>
                  )}
                  {selectedProduct.base_unit && (
                    <Badge variant="secondary" className="text-xs">{selectedProduct.base_unit}</Badge>
                  )}
                </div>
              </div>
              <Button variant="ghost" size="sm" onClick={() => { setSelectedProduct(null); setKeeperId(""); }}>
                Change
              </Button>
            </div>
          </div>

          {/* Which product to keep */}
          <div className="space-y-2">
            <Label className="text-sm font-semibold">Which product should survive?</Label>
            <RadioGroup value={keeperId} onValueChange={(v) => { setKeeperId(v); setCodeChoice("keeper"); }}>
              <div className="flex items-center gap-2 p-2 rounded-md border hover:bg-muted/30 cursor-pointer">
                <RadioGroupItem value={currentProduct.id} id="keep-current" />
                <label htmlFor="keep-current" className="text-sm cursor-pointer flex-1">
                  Keep <strong>{currentProduct.display_name || currentProduct.name}</strong>
                  {currentProduct.supplier_code && <span className="text-muted-foreground ml-1">(#{currentProduct.supplier_code})</span>}
                </label>
              </div>
              <div className="flex items-center gap-2 p-2 rounded-md border hover:bg-muted/30 cursor-pointer">
                <RadioGroupItem value={selectedProduct.id} id="keep-target" />
                <label htmlFor="keep-target" className="text-sm cursor-pointer flex-1">
                  Keep <strong>{selectedProduct.display_name || selectedProduct.name}</strong>
                  {selectedProduct.supplier_code && <span className="text-muted-foreground ml-1">(#{selectedProduct.supplier_code})</span>}
                </label>
              </div>
            </RadioGroup>
          </div>

          {/* Which supplier code to use */}
          {keeperId && currentProduct.supplier_code && selectedProduct.supplier_code && currentProduct.supplier_code !== selectedProduct.supplier_code && (
            <div className="space-y-2">
              <Label className="text-sm font-semibold">Which supplier code to use?</Label>
              <RadioGroup value={codeChoice} onValueChange={setCodeChoice}>
                <div className="flex items-center gap-2 p-2 rounded-md border hover:bg-muted/30 cursor-pointer">
                  <RadioGroupItem value="keeper" id="code-keeper" />
                  <label htmlFor="code-keeper" className="text-sm cursor-pointer flex-1">
                    Use <Badge variant="outline" className="font-mono mx-1">#{keeperProduct?.supplier_code}</Badge>
                    <span className="text-muted-foreground">(from {keeperProduct?.display_name || keeperProduct?.name})</span>
                  </label>
                </div>
                <div className="flex items-center gap-2 p-2 rounded-md border hover:bg-muted/30 cursor-pointer">
                  <RadioGroupItem value="loser" id="code-loser" />
                  <label htmlFor="code-loser" className="text-sm cursor-pointer flex-1">
                    Use <Badge variant="outline" className="font-mono mx-1">#{loserProduct?.supplier_code}</Badge>
                    <span className="text-muted-foreground">(from {loserProduct?.display_name || loserProduct?.name})</span>
                  </label>
                </div>
              </RadioGroup>
            </div>
          )}

          {/* Merge button */}
          {keeperId && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button className="w-full" variant="destructive" disabled={merging}>
                  <GitMerge className="h-4 w-4 mr-2" />
                  Merge Products
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Confirm merge</AlertDialogTitle>
                  <AlertDialogDescription>
                    Keep <strong>"{keeperProduct?.display_name || keeperProduct?.name}"</strong>
                    {codeChoice === "loser" && loserProduct?.supplier_code && (
                      <> with code <strong>#{loserProduct.supplier_code}</strong></>
                    )} and merge all data from <strong>"{loserProduct?.display_name || loserProduct?.name}"</strong> into it.
                    The duplicate will be deactivated. This cannot be undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={handleMerge} disabled={merging}>
                    {merging ? "Merging..." : "Yes, merge"}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
      )}
    </div>
  );
}
