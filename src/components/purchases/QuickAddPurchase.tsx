import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Zap } from "lucide-react";
import { toast } from "sonner";
import { useCreatePurchase, useSuppliers, PURCHASE_CATEGORIES } from "@/hooks/usePurchases";
import { useLocations } from "@/hooks/useLocations";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface QuickAddPurchaseProps {
  scopedLocation?: string;
}

export function QuickAddPurchase({ scopedLocation }: QuickAddPurchaseProps) {
  const [supplierId, setSupplierId] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(new Date().toISOString().split("T")[0]);
  const [location, setLocation] = useState(scopedLocation || "");
  const [category, setCategory] = useState("");

  const { data: suppliers = [] } = useSuppliers();
  const { data: locations = [] } = useLocations();
  const createPurchase = useCreatePurchase();

  // Sync location when scopedLocation changes
  useEffect(() => {
    if (scopedLocation) setLocation(scopedLocation);
  }, [scopedLocation]);

  const selectedSupplier = suppliers.find((s) => s.id === supplierId);

  const handleQuickAdd = () => {
    if (!supplierId || !amount || !date || !location || !category) {
      toast.error("Please fill in all fields");
      return;
    }

    createPurchase.mutate(
      {
        supplier_id: supplierId,
        total_amount: parseFloat(amount),
        invoice_date: date,
        location,
        category,
        status: "received",
      },
      {
        onSuccess: () => {
          toast.success("Purchase added");
          setAmount("");
        },
        onError: (err) => toast.error("Failed", { description: err.message }),
      }
    );
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-medium flex items-center gap-2">
          <Zap className="h-4 w-4 text-primary" />
          Quick Add
          {scopedLocation && (
            <span className="text-muted-foreground font-normal">— {scopedLocation}</span>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex flex-wrap items-end gap-2">
          <Select value={supplierId} onValueChange={(v) => {
            setSupplierId(v);
            const sup = suppliers.find((s) => s.id === v);
            if (sup?.default_category && !category) setCategory(sup.default_category);
          }}>
            <SelectTrigger className="w-[140px]"><SelectValue placeholder="Supplier" /></SelectTrigger>
            <SelectContent>
              {suppliers.map((s) => (
                <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Input
            type="number"
            step="0.01"
            placeholder="Amount"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="w-[100px]"
          />

          <Input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="w-[140px]"
          />

          {/* If scoped, show locked venue; otherwise show dropdown */}
          {scopedLocation ? (
            <div className="h-9 px-3 flex items-center rounded-md border bg-muted text-sm text-muted-foreground w-[130px]">
              {scopedLocation}
            </div>
          ) : (
            <Select value={location} onValueChange={setLocation}>
              <SelectTrigger className="w-[130px]"><SelectValue placeholder="Venue" /></SelectTrigger>
              <SelectContent>
                {locations.map((l) => (
                  <SelectItem key={l.id} value={l.id}>{l.shortName}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          <Select value={category} onValueChange={setCategory}>
            <SelectTrigger className="w-[110px]"><SelectValue placeholder="Category" /></SelectTrigger>
            <SelectContent>
              {PURCHASE_CATEGORIES.map((c) => (
                <SelectItem key={c} value={c}>{c}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Button onClick={handleQuickAdd} disabled={createPurchase.isPending} size="sm">
            {createPurchase.isPending ? "..." : "Add"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
