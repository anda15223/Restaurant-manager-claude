import { useState, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Upload, CheckCircle, AlertTriangle, Loader2, FileSpreadsheet } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useCostCenters } from "@/hooks/useCostCenters";
import { useUnits, useCreateUnit, useProducts, findOrCreateProduct, findUnitByCode } from "@/hooks/useInventory";
import { useAuth } from "@/hooks/useAuth";

interface CSVRow {
  product: string;
  qty: number;
  unit: string;
  cost?: number;
  unitResolved?: { id: string; code: string } | null;
  productResolved?: { id: string; name: string } | null;
  unitMissing?: boolean;
  status: "pending" | "ready" | "error" | "imported";
  error?: string;
}

function parseCSV(text: string): string[][] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  return lines.map((line) => {
    // Simple CSV parse (handles quoted fields)
    const result: string[] = [];
    let current = "";
    let inQuotes = false;
    for (const char of line) {
      if (char === '"') {
        inQuotes = !inQuotes;
      } else if ((char === "," || char === ";") && !inQuotes) {
        result.push(current.trim());
        current = "";
      } else {
        current += char;
      }
    }
    result.push(current.trim());
    return result;
  });
}

export function InventoryCSVImport() {
  const [rows, setRows] = useState<CSVRow[]>([]);
  const [headers, setHeaders] = useState<string[]>([]);
  const [columnMap, setColumnMap] = useState<Record<string, number>>({
    product: -1,
    qty: -1,
    unit: -1,
    cost: -1,
  });
  const [step, setStep] = useState<"upload" | "map" | "review" | "importing" | "done">("upload");
  const [loading, setLoading] = useState(false);
  const [targetLocationId, setTargetLocationId] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const { data: costCenters = [] } = useCostCenters();
  const { data: units = [] } = useUnits();
  const createUnit = useCreateUnit();
  const { user } = useAuth();

  const storageCC = costCenters.find((cc) => cc.name === "Storage Søborg");

  const handleFile = (f: File) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target?.result as string;
      const parsed = parseCSV(text);
      if (parsed.length < 2) {
        toast.error("CSV must have a header row and at least one data row");
        return;
      }
      setHeaders(parsed[0]);
      // Auto-detect columns
      const h = parsed[0].map((c) => c.toLowerCase());
      const autoMap: Record<string, number> = { product: -1, qty: -1, unit: -1, cost: -1 };
      h.forEach((col, i) => {
        if (col.includes("product") || col.includes("name") || col.includes("item") || col.includes("description")) autoMap.product = i;
        if (col.includes("qty") || col.includes("quantity") || col.includes("antal")) autoMap.qty = i;
        if (col.includes("unit") || col.includes("enhed")) autoMap.unit = i;
        if (col.includes("cost") || col.includes("price") || col.includes("pris")) autoMap.cost = i;
      });
      setColumnMap(autoMap);
      setTargetLocationId(storageCC?.id || "");
      setStep("map");
      // Store raw data rows
      const dataRows = parsed.slice(1).map((cols) => ({
        _raw: cols,
      }));
      // Temporarily store in state via a side channel
      (window as any).__csvRawRows = parsed.slice(1);
    };
    reader.readAsText(f);
  };

  const processMapping = async () => {
    const rawRows = (window as any).__csvRawRows as string[][] | undefined;
    if (!rawRows) return;
    setLoading(true);

    const processed: CSVRow[] = [];
    for (const cols of rawRows) {
      const product = columnMap.product >= 0 ? cols[columnMap.product]?.trim() : "";
      const qtyStr = columnMap.qty >= 0 ? cols[columnMap.qty]?.trim() : "";
      const unitStr = columnMap.unit >= 0 ? cols[columnMap.unit]?.trim() : "";
      const costStr = columnMap.cost >= 0 ? cols[columnMap.cost]?.trim() : "";

      if (!product) continue;
      const qty = parseFloat(qtyStr) || 0;
      const cost = costStr ? parseFloat(costStr) || undefined : undefined;

      // Check if unit exists
      const matchedUnit = units.find((u) => u.code.toLowerCase() === unitStr.toLowerCase());
      processed.push({
        product,
        qty,
        unit: unitStr || "pcs",
        cost,
        unitResolved: matchedUnit ? { id: matchedUnit.id, code: matchedUnit.code } : null,
        unitMissing: !matchedUnit && !!unitStr,
        status: matchedUnit || !unitStr ? "ready" : "pending",
      });
    }

    setRows(processed);
    setStep("review");
    setLoading(false);
  };

  const createMissingUnit = async (index: number) => {
    const row = rows[index];
    try {
      const newUnit = await createUnit.mutateAsync({ code: row.unit });
      setRows((prev) =>
        prev.map((r, i) =>
          i === index ? { ...r, unitResolved: { id: newUnit.id, code: newUnit.code }, unitMissing: false, status: "ready" } : r
        )
      );
      toast.success(`Unit "${row.unit}" created`);
    } catch (err: any) {
      toast.error(`Failed to create unit: ${err.message}`);
    }
  };

  const assignExistingUnit = (index: number, unitId: string) => {
    const unit = units.find((u) => u.id === unitId);
    if (unit) {
      setRows((prev) =>
        prev.map((r, i) =>
          i === index ? { ...r, unitResolved: { id: unit.id, code: unit.code }, unitMissing: false, unit: unit.code, status: "ready" } : r
        )
      );
    }
  };

  const handleImport = async () => {
    if (!targetLocationId) {
      toast.error("Select a target location");
      return;
    }
    const readyRows = rows.filter((r) => r.status === "ready" && r.qty > 0);
    if (readyRows.length === 0) {
      toast.error("No valid rows to import");
      return;
    }

    setStep("importing");
    setLoading(true);

    try {
      const movements: any[] = [];
      for (const row of readyRows) {
        // Find or create product
        const unitId = row.unitResolved?.id || units.find((u) => u.code === "pcs")?.id;
        if (!unitId) throw new Error(`No unit found for "${row.unit}"`);
        const product = await findOrCreateProduct(row.product, unitId);

        movements.push({
          location_id: targetLocationId,
          product_id: product.id,
          qty: row.qty,
          unit_id: unitId,
          unit_cost: row.cost || null,
          movement_type: "import" as const,
          reference_type: "csv",
          created_by: user?.id,
        });
      }

      const { error } = await supabase.from("inventory_movements").insert(movements);
      if (error) throw error;

      setRows((prev) => prev.map((r) => (r.status === "ready" ? { ...r, status: "imported" as const } : r)));
      setStep("done");
      toast.success(`${movements.length} items imported to inventory`);
    } catch (err: any) {
      toast.error(`Import failed: ${err.message}`);
      setStep("review");
    } finally {
      setLoading(false);
    }
  };

  const allReady = rows.length > 0 && rows.every((r) => r.status === "ready" || r.status === "imported");

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FileSpreadsheet className="h-5 w-5" />
          Import Inventory from CSV
        </CardTitle>
        <CardDescription>Upload a CSV file to add stock to Storage or a venue</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {step === "upload" && (
          <div className="flex flex-col items-center gap-4 py-8 border-2 border-dashed rounded-lg">
            <Upload className="h-8 w-8 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">Upload a CSV with columns: product, quantity, unit, cost (optional)</p>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,.txt"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile(f);
              }}
            />
            <Button onClick={() => fileRef.current?.click()}>
              <Upload className="h-4 w-4 mr-2" /> Select CSV File
            </Button>
          </div>
        )}

        {step === "map" && (
          <div className="space-y-4">
            <p className="text-sm font-medium">Map your CSV columns:</p>
            <div className="text-xs text-muted-foreground mb-2">
              Detected headers: {headers.join(", ")}
            </div>
            <div className="grid grid-cols-2 gap-3">
              {(["product", "qty", "unit", "cost"] as const).map((field) => (
                <div key={field} className="space-y-1">
                  <label className="text-xs font-medium capitalize">{field} {field !== "cost" && "*"}</label>
                  <Select
                    value={columnMap[field]?.toString()}
                    onValueChange={(v) => setColumnMap((prev) => ({ ...prev, [field]: parseInt(v) }))}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue placeholder="Select column" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="-1" className="text-xs">— None —</SelectItem>
                      {headers.map((h, i) => (
                        <SelectItem key={i} value={i.toString()} className="text-xs">{h}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ))}
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Target Location *</label>
              <Select value={targetLocationId} onValueChange={setTargetLocationId}>
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="Select location" />
                </SelectTrigger>
                <SelectContent>
                  {costCenters.map((cc) => (
                    <SelectItem key={cc.id} value={cc.id} className="text-xs">{cc.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => setStep("upload")}>Back</Button>
              <Button size="sm" onClick={processMapping} disabled={columnMap.product < 0 || columnMap.qty < 0 || loading}>
                {loading ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
                Process
              </Button>
            </div>
          </div>
        )}

        {(step === "review" || step === "done") && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium">{rows.length} rows found</p>
              {step === "review" && (
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={() => setStep("upload")}>Start Over</Button>
                  <Button size="sm" onClick={handleImport} disabled={!allReady || loading}>
                    {loading ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <CheckCircle className="h-4 w-4 mr-1" />}
                    Import {rows.filter((r) => r.status === "ready").length} items
                  </Button>
                </div>
              )}
              {step === "done" && (
                <Button size="sm" onClick={() => { setStep("upload"); setRows([]); }}>
                  Import Another
                </Button>
              )}
            </div>
            <div className="rounded-md border overflow-x-auto max-h-[400px] overflow-y-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-xs">Product</TableHead>
                    <TableHead className="text-xs">Qty</TableHead>
                    <TableHead className="text-xs">Unit</TableHead>
                    <TableHead className="text-xs">Cost</TableHead>
                    <TableHead className="text-xs">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row, i) => (
                    <TableRow key={i}>
                      <TableCell className="text-xs py-1">{row.product}</TableCell>
                      <TableCell className="text-xs py-1">{row.qty}</TableCell>
                      <TableCell className="text-xs py-1">
                        {row.unitMissing ? (
                          <div className="flex items-center gap-1">
                            <Badge variant="destructive" className="text-[10px]">{row.unit} ?</Badge>
                            <Button variant="ghost" size="sm" className="h-5 text-[10px] px-1" onClick={() => createMissingUnit(i)}>
                              Create
                            </Button>
                            <Select onValueChange={(v) => assignExistingUnit(i, v)}>
                              <SelectTrigger className="h-5 text-[10px] w-16"><SelectValue placeholder="Pick" /></SelectTrigger>
                              <SelectContent>
                                {units.map((u) => <SelectItem key={u.id} value={u.id} className="text-xs">{u.code}</SelectItem>)}
                              </SelectContent>
                            </Select>
                          </div>
                        ) : (
                          <span>{row.unitResolved?.code || row.unit}</span>
                        )}
                      </TableCell>
                      <TableCell className="text-xs py-1">{row.cost?.toFixed(2) || "—"}</TableCell>
                      <TableCell className="text-xs py-1">
                        {row.status === "ready" && <Badge variant="outline" className="text-[10px]"><CheckCircle className="h-3 w-3 mr-1" />Ready</Badge>}
                        {row.status === "pending" && <Badge variant="secondary" className="text-[10px]"><AlertTriangle className="h-3 w-3 mr-1" />Fix unit</Badge>}
                        {row.status === "imported" && <Badge className="text-[10px] bg-green-600"><CheckCircle className="h-3 w-3 mr-1" />Imported</Badge>}
                        {row.status === "error" && <Badge variant="destructive" className="text-[10px]">{row.error}</Badge>}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        )}

        {step === "importing" && (
          <div className="flex flex-col items-center gap-3 py-8">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-sm text-muted-foreground">Importing inventory...</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
