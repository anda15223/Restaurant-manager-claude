import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Settings, Plus } from "lucide-react";
import { toast } from "sonner";
import { useSuppliers, useCreateSupplier, useUpdateSupplier, PURCHASE_CATEGORIES } from "@/hooks/usePurchases";

export function SupplierManager() {
  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [cvr, setCvr] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [paymentTerms, setPaymentTerms] = useState("");
  const [defaultCategory, setDefaultCategory] = useState("");

  const { data: suppliers = [] } = useSuppliers();
  const createSupplier = useCreateSupplier();
  const updateSupplier = useUpdateSupplier();

  const resetForm = () => {
    setEditId(null);
    setName("");
    setCvr("");
    setEmail("");
    setPhone("");
    setPaymentTerms("");
    setDefaultCategory("");
  };

  const handleSave = () => {
    if (!name.trim()) {
      toast.error("Supplier name is required");
      return;
    }

    const data = {
      name: name.trim(),
      cvr: cvr || undefined,
      email: email || undefined,
      phone: phone || undefined,
      payment_terms: paymentTerms || undefined,
      default_category: defaultCategory || undefined,
    };

    if (editId) {
      updateSupplier.mutate(
        { id: editId, ...data },
        {
          onSuccess: () => { toast.success("Supplier updated"); resetForm(); setOpen(false); },
          onError: (err) => toast.error("Failed", { description: err.message }),
        }
      );
    } else {
      createSupplier.mutate(data, {
        onSuccess: () => { toast.success("Supplier added"); resetForm(); setOpen(false); },
        onError: (err) => toast.error("Failed", { description: err.message }),
      });
    }
  };

  const handleEdit = (supplier: any) => {
    setEditId(supplier.id);
    setName(supplier.name);
    setCvr(supplier.cvr || "");
    setEmail(supplier.email || "");
    setPhone(supplier.phone || "");
    setPaymentTerms(supplier.payment_terms || "");
    setDefaultCategory(supplier.default_category || "");
    setOpen(true);
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            <Settings className="h-4 w-4 text-primary" />
            Suppliers
          </CardTitle>
          <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) resetForm(); }}>
            <DialogTrigger asChild>
              <Button variant="outline" size="sm" className="gap-1">
                <Plus className="h-3.5 w-3.5" />
                Add
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{editId ? "Edit" : "Add"} Supplier</DialogTitle>
              </DialogHeader>
              <div className="space-y-3">
                <div>
                  <Label>Name *</Label>
                  <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Supplier name" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label>CVR</Label>
                    <Input value={cvr} onChange={(e) => setCvr(e.target.value)} placeholder="Optional" />
                  </div>
                  <div>
                    <Label>Phone</Label>
                    <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Optional" />
                  </div>
                </div>
                <div>
                  <Label>Email</Label>
                  <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Optional" />
                </div>
                <div>
                  <Label>Payment Terms</Label>
                  <Input value={paymentTerms} onChange={(e) => setPaymentTerms(e.target.value)} placeholder="e.g. Net 30" />
                </div>
                <div>
                  <Label>Default Category</Label>
                  <Select value={defaultCategory} onValueChange={setDefaultCategory}>
                    <SelectTrigger><SelectValue placeholder="None" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None</SelectItem>
                      {PURCHASE_CATEGORIES.map((c) => (
                        <SelectItem key={c} value={c}>{c}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Button onClick={handleSave} className="w-full" disabled={createSupplier.isPending || updateSupplier.isPending}>
                  {editId ? "Update" : "Add"} Supplier
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </CardHeader>
      <CardContent>
        <div className="flex flex-wrap gap-2">
          {suppliers.map((s) => (
            <Button
              key={s.id}
              variant="outline"
              size="sm"
              className="text-xs"
              onClick={() => handleEdit(s)}
            >
              {s.name}
            </Button>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
