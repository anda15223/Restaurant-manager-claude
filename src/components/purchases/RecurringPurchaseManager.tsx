import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { RepeatIcon, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useSuppliers, PURCHASE_CATEGORIES } from "@/hooks/usePurchases";
import { useLocations } from "@/hooks/useLocations";
import { useAuth } from "@/hooks/useAuth";

interface RecurringPurchase {
  id: string;
  supplier_id: string;
  location: string;
  category: string;
  total_amount: number;
  vat_amount: number | null;
  notes: string | null;
  frequency: string;
  day_of_week: number | null;
  day_of_month: number | null;
  is_active: boolean;
  last_created_at: string | null;
  next_due_date: string | null;
  suppliers?: { name: string } | null;
}

function useRecurringPurchases() {
  return useQuery({
    queryKey: ["recurring_purchases"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("recurring_purchases")
        .select("*, suppliers(name)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as RecurringPurchase[];
    },
  });
}

function useCreateRecurring() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (rec: Omit<RecurringPurchase, "id" | "last_created_at" | "suppliers">) => {
      const { data, error } = await supabase
        .from("recurring_purchases")
        .insert({ ...rec, created_by: user?.id })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["recurring_purchases"] }),
  });
}

function useToggleRecurring() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, is_active }: { id: string; is_active: boolean }) => {
      const { error } = await supabase.from("recurring_purchases").update({ is_active }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["recurring_purchases"] }),
  });
}

function useDeleteRecurring() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("recurring_purchases").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["recurring_purchases"] }),
  });
}

const DAYS_OF_WEEK = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function RecurringPurchaseManager() {
  const [open, setOpen] = useState(false);
  const { data: recurring = [] } = useRecurringPurchases();
  const { data: suppliers = [] } = useSuppliers();
  const { data: locations = [] } = useLocations();
  const createRecurring = useCreateRecurring();
  const toggleRecurring = useToggleRecurring();
  const deleteRecurring = useDeleteRecurring();

  const [form, setForm] = useState({
    supplier_id: "",
    location: "",
    category: "",
    total_amount: "",
    vat_amount: "",
    notes: "",
    frequency: "weekly",
    day_of_week: 1,
    day_of_month: 1,
  });

  const handleCreate = () => {
    if (!form.supplier_id || !form.location || !form.category || !form.total_amount) {
      toast.error("Fill all required fields");
      return;
    }

    // Calculate next due date
    const now = new Date();
    let nextDue = new Date();
    if (form.frequency === "monthly") {
      nextDue.setDate(form.day_of_month);
      if (nextDue <= now) nextDue.setMonth(nextDue.getMonth() + 1);
    } else {
      const diff = (form.day_of_week - now.getDay() + 7) % 7 || 7;
      nextDue.setDate(now.getDate() + diff);
    }

    createRecurring.mutate(
      {
        supplier_id: form.supplier_id,
        location: form.location,
        category: form.category,
        total_amount: parseFloat(form.total_amount),
        vat_amount: form.vat_amount ? parseFloat(form.vat_amount) : null,
        notes: form.notes || null,
        frequency: form.frequency,
        day_of_week: form.frequency !== "monthly" ? form.day_of_week : null,
        day_of_month: form.frequency === "monthly" ? form.day_of_month : null,
        is_active: true,
        next_due_date: nextDue.toISOString().split("T")[0],
      },
      {
        onSuccess: () => {
          toast.success("Recurring purchase created");
          setOpen(false);
          setForm({ supplier_id: "", location: "", category: "", total_amount: "", vat_amount: "", notes: "", frequency: "weekly", day_of_week: 1, day_of_month: 1 });
        },
        onError: (err) => toast.error("Failed", { description: err.message }),
      }
    );
  };

  const getFrequencyLabel = (rec: RecurringPurchase) => {
    if (rec.frequency === "monthly") return `Monthly (day ${rec.day_of_month})`;
    if (rec.frequency === "biweekly") return `Biweekly (${DAYS_OF_WEEK[rec.day_of_week || 0]})`;
    return `Weekly (${DAYS_OF_WEEK[rec.day_of_week || 0]})`;
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-3">
        <CardTitle className="text-sm font-medium flex items-center gap-2">
          <RepeatIcon className="h-4 w-4 text-primary" />
          Recurring Purchases
        </CardTitle>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button size="sm" variant="outline" className="gap-1">
              <Plus className="h-3 w-3" /> Add
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>New Recurring Purchase</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div>
                <Label>Supplier *</Label>
                <Select value={form.supplier_id} onValueChange={(v) => setForm((p) => ({ ...p, supplier_id: v }))}>
                  <SelectTrigger><SelectValue placeholder="Select supplier" /></SelectTrigger>
                  <SelectContent>
                    {suppliers.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Venue *</Label>
                  <Select value={form.location} onValueChange={(v) => setForm((p) => ({ ...p, location: v }))}>
                    <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                    <SelectContent>
                      {locations.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Category *</Label>
                  <Select value={form.category} onValueChange={(v) => setForm((p) => ({ ...p, category: v }))}>
                    <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                    <SelectContent>
                      {PURCHASE_CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Amount (DKK) *</Label>
                  <Input type="number" step="0.01" value={form.total_amount} onChange={(e) => setForm((p) => ({ ...p, total_amount: e.target.value }))} />
                </div>
                <div>
                  <Label>VAT (DKK)</Label>
                  <Input type="number" step="0.01" value={form.vat_amount} onChange={(e) => setForm((p) => ({ ...p, vat_amount: e.target.value }))} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Frequency</Label>
                  <Select value={form.frequency} onValueChange={(v) => setForm((p) => ({ ...p, frequency: v }))}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="weekly">Weekly</SelectItem>
                      <SelectItem value="biweekly">Biweekly</SelectItem>
                      <SelectItem value="monthly">Monthly</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  {form.frequency === "monthly" ? (
                    <>
                      <Label>Day of month</Label>
                      <Input type="number" min={1} max={28} value={form.day_of_month} onChange={(e) => setForm((p) => ({ ...p, day_of_month: parseInt(e.target.value) }))} />
                    </>
                  ) : (
                    <>
                      <Label>Day of week</Label>
                      <Select value={String(form.day_of_week)} onValueChange={(v) => setForm((p) => ({ ...p, day_of_week: parseInt(v) }))}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {DAYS_OF_WEEK.map((d, i) => <SelectItem key={i} value={String(i)}>{d}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </>
                  )}
                </div>
              </div>
              <div>
                <Label>Notes</Label>
                <Input value={form.notes} onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))} placeholder="Optional" />
              </div>
              <Button onClick={handleCreate} className="w-full" disabled={createRecurring.isPending}>
                {createRecurring.isPending ? "Creating..." : "Create Recurring Purchase"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </CardHeader>
      <CardContent>
        {recurring.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-4">
            No recurring purchases set up. Add one to automate repeat orders.
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Supplier</TableHead>
                <TableHead>Amount</TableHead>
                <TableHead>Frequency</TableHead>
                <TableHead>Next Due</TableHead>
                <TableHead>Active</TableHead>
                <TableHead></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {recurring.map((rec) => (
                <TableRow key={rec.id}>
                  <TableCell className="font-medium">{rec.suppliers?.name || "Unknown"}</TableCell>
                  <TableCell>{rec.total_amount.toLocaleString("da-DK")} kr.</TableCell>
                  <TableCell>
                    <Badge variant="outline" className="text-xs">{getFrequencyLabel(rec)}</Badge>
                  </TableCell>
                  <TableCell className="text-sm">{rec.next_due_date || "—"}</TableCell>
                  <TableCell>
                    <Switch
                      checked={rec.is_active}
                      onCheckedChange={(checked) => toggleRecurring.mutate({ id: rec.id, is_active: checked })}
                    />
                  </TableCell>
                  <TableCell>
                    <Button variant="ghost" size="icon" onClick={() => deleteRecurring.mutate(rec.id)}>
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
