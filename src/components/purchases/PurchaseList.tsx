import { useState, useMemo, useEffect } from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Paperclip, Trash2, ChevronDown, ChevronRight, ShieldAlert, FileDown, Eye } from "lucide-react";
import { format } from "date-fns";
import { usePurchases, useSuppliers, useDeletePurchase, PURCHASE_CATEGORIES } from "@/hooks/usePurchases";
import { usePurchaseAllocations } from "@/hooks/usePurchaseAllocations";
import { useLocations } from "@/hooks/useLocations";
import { useCostCenters } from "@/hooks/useCostCenters";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/integrations/supabase/client";
import {
  Popover, PopoverContent, PopoverTrigger,
} from "@/components/ui/popover";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PdfCanvasViewer } from "@/components/PdfCanvasViewer";

const normalize = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ø/g, "o").replace(/æ/g, "ae").replace(/å/g, "a").toLowerCase().trim();

const IMAGE_EXTENSIONS = new Set(["png", "jpg", "jpeg", "webp", "gif", "bmp", "svg", "avif"]);
type ViewerType = "pdf" | "image" | "other";

interface PurchaseListProps {
  scopedLocation?: string;
}

export function PurchaseList({ scopedLocation }: PurchaseListProps) {
  const [filterLocation, setFilterLocation] = useState<string>(scopedLocation || "");
  const [filterSupplier, setFilterSupplier] = useState<string>("");
  const [filterCategory, setFilterCategory] = useState<string>("");
  const [sortBy, setSortBy] = useState<"invoice_date" | "created_at">("invoice_date");
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set());
  const [isViewerOpen, setIsViewerOpen] = useState(false);
  const [isViewerLoading, setIsViewerLoading] = useState(false);
  const [viewerUrl, setViewerUrl] = useState<string | null>(null);
  const [viewerType, setViewerType] = useState<ViewerType>("other");

  // Sync filter when scopedLocation changes
  useEffect(() => {
    if (scopedLocation) setFilterLocation(scopedLocation);
  }, [scopedLocation]);

  useEffect(() => {
    return () => {
      if (viewerUrl) URL.revokeObjectURL(viewerUrl);
    };
  }, [viewerUrl]);

  const handleViewerOpenChange = (open: boolean) => {
    setIsViewerOpen(open);
    if (!open) {
      if (viewerUrl) URL.revokeObjectURL(viewerUrl);
      setViewerUrl(null);
      setViewerType("other");
      setIsViewerLoading(false);
    }
  };

  const getViewerType = (attachmentUrl: string): ViewerType => {
    const ext = attachmentUrl.split(".").pop()?.toLowerCase() ?? "";
    if (ext === "pdf") return "pdf";
    if (IMAGE_EXTENSIONS.has(ext)) return "image";
    return "other";
  };

  // Don't filter by location at DB level — we filter client-side using allocations
  const { data: allPurchases, isLoading } = usePurchases({
    supplier_id: filterSupplier && filterSupplier !== "all" ? filterSupplier : undefined,
    category: filterCategory && filterCategory !== "all" ? filterCategory : undefined,
    sortBy,
  });
  const { data: suppliers = [] } = useSuppliers();
  const { data: locations = [] } = useLocations();
  const { data: costCenters = [] } = useCostCenters();
  const deletePurchase = useDeletePurchase();

  const allPurchaseIds = useMemo(() => (allPurchases || []).map((p) => p.id), [allPurchases]);
  const { data: allocations } = usePurchaseAllocations(allPurchaseIds);

  // When a venue filter is active, find the matching cost center ID
  const filteredCostCenterId = useMemo(() => {
    if (!filterLocation || filterLocation === "all") return null;
    const normFilter = normalize(filterLocation);
    const match = costCenters.find((cc) => normalize(cc.name) === normFilter);
    return match?.id ?? null;
  }, [filterLocation, costCenters]);

  // Client-side venue filter: include purchases whose location matches OR that have allocations to the filtered cost center
  const purchases = useMemo(() => {
    if (!filterLocation || filterLocation === "all" || !allPurchases) return allPurchases;
    return allPurchases.filter((p) => {
      // Direct location match
      if (normalize(p.location) === normalize(filterLocation)) return true;
      // Has allocation to the filtered cost center
      if (filteredCostCenterId && allocations?.[p.id]?.some((a) => a.cost_center_id === filteredCostCenterId)) return true;
      return false;
    });
  }, [allPurchases, filterLocation, filteredCostCenterId, allocations]);

  const toggleRow = (id: string) => {
    setExpandedRows((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleDelete = (id: string) => {
    if (!confirm("Delete this purchase?")) return;
    deletePurchase.mutate(id, {
      onSuccess: () => toast.success("Deleted"),
      onError: (err) => toast.error("Failed", { description: err.message }),
    });
  };

  const formatAmount = (n: number) =>
    new Intl.NumberFormat("da-DK", { style: "currency", currency: "DKK", maximumFractionDigits: 0 }).format(n);

  const getProxiedFileUrl = async (attachmentUrl: string): Promise<string | null> => {
    const toBlob = (payload: unknown): Blob | null => {
      if (payload instanceof Blob) return payload;
      if (payload instanceof ArrayBuffer) return new Blob([payload]);
      if (ArrayBuffer.isView(payload)) {
        const view = payload as ArrayBufferView;
        const bytes = new Uint8Array(view.byteLength);
        bytes.set(new Uint8Array(view.buffer, view.byteOffset, view.byteLength));
        return new Blob([bytes]);
      }
      if (typeof payload === "string") return new Blob([payload]);

      if (
        payload &&
        typeof payload === "object" &&
        "data" in payload &&
        Array.isArray((payload as { data?: unknown }).data)
      ) {
        return new Blob([new Uint8Array((payload as { data: number[] }).data)]);
      }

      return null;
    };

    try {
      const { data, error } = await supabase.functions.invoke("serve-invoice", {
        body: { filePath: attachmentUrl },
      });

      if (error) throw error;

      const blob = toBlob(data);
      if (!blob || blob.size === 0) throw new Error("Invalid proxy response");

      return URL.createObjectURL(blob);
    } catch (invokeErr) {
      console.warn("Function invoke failed, retrying with direct function fetch", invokeErr);

      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (!session?.access_token) throw new Error("No active session");

        const resp = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/serve-invoice`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.access_token}`,
            apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
          },
          body: JSON.stringify({ filePath: attachmentUrl }),
        });

        if (!resp.ok) throw new Error(`Proxy request failed (${resp.status})`);

        const blob = await resp.blob();
        if (!blob.size) throw new Error("Empty file response");

        return URL.createObjectURL(blob);
      } catch (fallbackErr) {
        console.error("Both proxy attempts failed:", fallbackErr);
        return null;
      }
    }
  };

  const handleViewInvoice = async (attachmentUrl: string) => {
    setIsViewerOpen(true);
    setIsViewerLoading(true);
    setViewerType(getViewerType(attachmentUrl));

    if (viewerUrl) {
      URL.revokeObjectURL(viewerUrl);
      setViewerUrl(null);
    }

    const blobUrl = await getProxiedFileUrl(attachmentUrl);
    if (!blobUrl) {
      setIsViewerOpen(false);
      setIsViewerLoading(false);
      toast.error("Failed to load invoice file");
      return;
    }

    setViewerUrl(blobUrl);
    setIsViewerLoading(false);
  };

  const handleDownloadInvoice = async (attachmentUrl: string, supplierName?: string, invoiceDate?: string) => {
    const blobUrl = await getProxiedFileUrl(attachmentUrl);
    if (!blobUrl) {
      toast.error("Failed to download invoice");
      return;
    }
    const ext = attachmentUrl.split(".").pop() || "pdf";
    const fileName = `invoice-${supplierName || "unknown"}-${invoiceDate || "nodate"}.${ext}`;
    const a = document.createElement("a");
    a.href = blobUrl;
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 30_000);
  };

  return (
    <div className="space-y-4">
      {/* Filters — hide venue filter when scoped */}
      <div className="flex flex-wrap gap-2">
        {!scopedLocation && (
          <Select value={filterLocation} onValueChange={setFilterLocation}>
            <SelectTrigger className="w-[150px]"><SelectValue placeholder="All venues" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All venues</SelectItem>
              {locations.map((l) => (
                <SelectItem key={l.id} value={l.id}>{l.shortName}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        <Select value={filterSupplier} onValueChange={setFilterSupplier}>
          <SelectTrigger className="w-[150px]"><SelectValue placeholder="All suppliers" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All suppliers</SelectItem>
            {suppliers.map((s) => (
              <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={filterCategory} onValueChange={setFilterCategory}>
          <SelectTrigger className="w-[130px]"><SelectValue placeholder="All categories" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All categories</SelectItem>
            {PURCHASE_CATEGORIES.map((c) => (
              <SelectItem key={c} value={c}>{c}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={sortBy} onValueChange={(v) => setSortBy(v as "invoice_date" | "created_at")}>
          <SelectTrigger className="w-[150px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="invoice_date">Sort: Invoice date</SelectItem>
            <SelectItem value="created_at">Sort: Upload date</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Table */}
      {isLoading ? (
        <div className="space-y-2">
          {[...Array(5)].map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}
        </div>
      ) : (
        <div className="rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                {!scopedLocation && <TableHead className="w-[30px]"></TableHead>}
                <TableHead>Date</TableHead>
                <TableHead>Supplier</TableHead>
                <TableHead>Venue</TableHead>
                <TableHead>Category</TableHead>
                <TableHead className="text-right">Net (ex-VAT)</TableHead>
                <TableHead className="text-right">VAT</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-xs text-muted-foreground">Uploaded</TableHead>
                <TableHead className="w-[60px]"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {purchases?.length === 0 && (
                <TableRow>
                  <TableCell colSpan={scopedLocation ? 10 : 11} className="text-center text-muted-foreground py-8">
                    No purchases found. Add your first one above.
                  </TableCell>
                </TableRow>
              )}
              {purchases?.map((p) => {
                const netAmount = p.vat_amount ? p.total_amount - p.vat_amount : p.total_amount;
                const allocs = allocations?.[p.id];
                const hasAllocs = allocs && allocs.length > 1;
                const isExpanded = expandedRows.has(p.id);

                // When venue filter is active and purchase has allocations, show only that venue's portion
                const filteredAlloc = filteredCostCenterId && allocs
                  ? allocs.find((a) => a.cost_center_id === filteredCostCenterId)
                  : null;

                const displayNet = filteredAlloc ? filteredAlloc.net_amount : netAmount;
                const displayVat = filteredAlloc ? filteredAlloc.vat_amount : (p.vat_amount || 0);
                const displayTotal = displayNet + displayVat;

                // When scoped, don't show expand/collapse for split invoices
                const showExpand = hasAllocs && !scopedLocation;

                return (
                  <>
                    <TableRow key={p.id} className={showExpand ? "cursor-pointer" : ""} onClick={() => showExpand && toggleRow(p.id)}>
                      {!scopedLocation && (
                        <TableCell className="px-2">
                          {showExpand && (
                            isExpanded
                              ? <ChevronDown className="h-4 w-4 text-muted-foreground" />
                              : <ChevronRight className="h-4 w-4 text-muted-foreground" />
                          )}
                        </TableCell>
                      )}
                      <TableCell className="whitespace-nowrap">{format(new Date(p.invoice_date), "dd MMM yyyy")}</TableCell>
                      <TableCell>{p.suppliers?.name || "—"}</TableCell>
                      <TableCell className="text-xs">
                        {filteredAlloc ? filteredAlloc.cost_center_name : p.location}
                        {filteredAlloc && (
                          <Badge variant="outline" className="ml-1 text-[10px] px-1 py-0">
                            {netAmount > 0 ? Math.round((filteredAlloc.net_amount / netAmount) * 100) : 0}%
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell><Badge variant="secondary" className="text-xs">{p.category}</Badge></TableCell>
                      <TableCell className="text-right font-semibold text-primary">{formatAmount(displayNet)}</TableCell>
                      <TableCell className="text-right text-muted-foreground text-xs">{displayVat ? formatAmount(displayVat) : "—"}</TableCell>
                      <TableCell className="text-right text-muted-foreground text-xs">{formatAmount(displayTotal)}</TableCell>
                      <TableCell>
                        <Badge variant={p.status === "paid" ? "default" : "outline"} className="text-xs">
                          {p.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                        {format(new Date(p.created_at), "dd MMM HH:mm")}
                      </TableCell>
                      <TableCell>
                        <div className="flex gap-1 items-center" onClick={(e) => e.stopPropagation()}>
                          {(p as any).force_confirmed && (
                            <ShieldAlert className="h-3.5 w-3.5 text-destructive" />
                          )}
                          {p.attachment_url && (
                            <Popover>
                              <PopoverTrigger asChild>
                                <Button variant="ghost" size="icon" className="h-6 w-6">
                                  <Paperclip className="h-3.5 w-3.5 text-primary" />
                                </Button>
                              </PopoverTrigger>
                              <PopoverContent className="w-auto p-1" align="end">
                                <div className="flex flex-col gap-0.5">
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="justify-start gap-2 text-xs h-7"
                                    onClick={() => handleViewInvoice(p.attachment_url!)}
                                  >
                                    <Eye className="h-3.5 w-3.5" /> View Invoice
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="justify-start gap-2 text-xs h-7"
                                    onClick={() => handleDownloadInvoice(p.attachment_url!, p.suppliers?.name, p.invoice_date)}
                                  >
                                    <FileDown className="h-3.5 w-3.5" /> Download
                                  </Button>
                                </div>
                              </PopoverContent>
                            </Popover>
                          )}
                          <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => handleDelete(p.id)}>
                            <Trash2 className="h-3.5 w-3.5 text-destructive" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                    {/* Allocation sub-rows — only when not scoped */}
                    {showExpand && isExpanded && allocs.map((a) => {
                      const pct = netAmount > 0 ? Math.round((a.net_amount / netAmount) * 100) : 0;
                      return (
                        <TableRow key={`${p.id}-${a.cost_center_id}`} className="bg-muted/30">
                          <TableCell></TableCell>
                          <TableCell></TableCell>
                          <TableCell></TableCell>
                          <TableCell className="text-xs pl-4">
                            <span className="text-muted-foreground">↳</span>{" "}
                            <span className="font-medium">{a.cost_center_name}</span>
                            <Badge variant="outline" className="ml-2 text-[10px] px-1 py-0">{pct}%</Badge>
                          </TableCell>
                          <TableCell></TableCell>
                          <TableCell className="text-right text-xs font-semibold text-primary">{formatAmount(a.net_amount)}</TableCell>
                          <TableCell className="text-right text-muted-foreground text-xs">{a.vat_amount ? formatAmount(a.vat_amount) : "—"}</TableCell>
                          <TableCell className="text-right text-muted-foreground text-xs">{formatAmount(a.net_amount + a.vat_amount)}</TableCell>
                          <TableCell></TableCell>
                          <TableCell></TableCell>
                          <TableCell></TableCell>
                        </TableRow>
                      );
                    })}
                  </>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
      <Dialog open={isViewerOpen} onOpenChange={handleViewerOpenChange}>
        <DialogContent className="max-w-5xl h-[85vh] p-3 sm:p-4">
          <DialogHeader className="px-1">
            <DialogTitle>Invoice preview</DialogTitle>
          </DialogHeader>
          <div className="h-full w-full overflow-hidden rounded-md border bg-background">
            {isViewerLoading ? (
              <div className="h-full w-full flex items-center justify-center text-sm text-muted-foreground">
                Loading invoice...
              </div>
            ) : viewerUrl && viewerType === "pdf" ? (
              <PdfCanvasViewer url={viewerUrl} className="h-full w-full" />
            ) : viewerUrl && viewerType === "image" ? (
              <div className="h-full w-full flex items-center justify-center overflow-auto p-2">
                <img src={viewerUrl} alt="Invoice preview" className="max-h-full max-w-full object-contain" />
              </div>
            ) : (
              <div className="h-full w-full flex items-center justify-center text-sm text-muted-foreground">
                Invoice preview unavailable for this file type
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
