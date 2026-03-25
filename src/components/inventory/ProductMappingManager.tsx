import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Trash2, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { useInvoiceProductMappings, useCreateMapping, useDeleteMapping } from "@/hooks/useInvoiceProductMapping";
import { useProducts, useCreateProduct } from "@/hooks/useInventory";

export function ProductMappingManager() {
  const { data: mappings = [], isLoading } = useInvoiceProductMappings();
  const { data: products = [] } = useProducts();
  const createMapping = useCreateMapping();
  const deleteMapping = useDeleteMapping();
  const createProduct = useCreateProduct();

  const [invoiceName, setInvoiceName] = useState("");
  const [selectedProductId, setSelectedProductId] = useState("");
  const [newProductName, setNewProductName] = useState("");
  const [search, setSearch] = useState("");
  const [showNewProduct, setShowNewProduct] = useState(false);

  const filtered = mappings.filter(
    (m) =>
      m.invoice_product_name.toLowerCase().includes(search.toLowerCase()) ||
      m.products?.name?.toLowerCase().includes(search.toLowerCase())
  );

  const handleAdd = async () => {
    if (!invoiceName.trim()) return toast.error("Enter invoice product name");
    let productId = selectedProductId;

    if (showNewProduct && newProductName.trim()) {
      try {
        const p = await createProduct.mutateAsync({ name: newProductName.trim() });
        productId = p.id;
      } catch {
        return toast.error("Failed to create product");
      }
    }

    if (!productId) return toast.error("Select or create a standard product");

    try {
      await createMapping.mutateAsync({ invoice_product_name: invoiceName.trim(), product_id: productId });
      setInvoiceName("");
      setSelectedProductId("");
      setNewProductName("");
      setShowNewProduct(false);
      toast.success("Mapping added");
    } catch (e: any) {
      toast.error(e.message?.includes("unique") ? "This invoice name is already mapped" : "Failed to add mapping");
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteMapping.mutateAsync(id);
      toast.success("Mapping removed");
    } catch {
      toast.error("Failed to delete");
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          🔗 Invoice Product Mapping
          <Badge variant="secondary">{mappings.length} mappings</Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Map invoice product names (often in Danish or abbreviated) to your standard products. 
          Once mapped, future invoices auto-match.
        </p>

        {/* Add new mapping */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2 p-3 rounded-lg border bg-muted/30">
          <Input
            placeholder="Invoice name (e.g. Citron ØKO 15kg)"
            value={invoiceName}
            onChange={(e) => setInvoiceName(e.target.value)}
          />
          {!showNewProduct ? (
            <div className="flex gap-1">
              <Select value={selectedProductId} onValueChange={setSelectedProductId}>
                <SelectTrigger className="flex-1">
                  <SelectValue placeholder="Standard product..." />
                </SelectTrigger>
                <SelectContent>
                  {products.map((p) => (
                    <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button size="icon" variant="outline" onClick={() => setShowNewProduct(true)} title="Create new product">
                <Plus className="h-4 w-4" />
              </Button>
            </div>
          ) : (
            <div className="flex gap-1">
              <Input
                placeholder="New product name"
                value={newProductName}
                onChange={(e) => setNewProductName(e.target.value)}
              />
              <Button size="icon" variant="ghost" onClick={() => setShowNewProduct(false)}>✕</Button>
            </div>
          )}
          <Button onClick={handleAdd} disabled={createMapping.isPending}>
            <Plus className="h-4 w-4 mr-1" /> Add Mapping
          </Button>
        </div>

        {/* Search */}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search mappings..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>

        {/* Table */}
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Loading...</p>
        ) : (
          <div className="rounded-md border max-h-96 overflow-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Invoice Product Name</TableHead>
                  <TableHead>→ Standard Product</TableHead>
                  <TableHead className="w-12"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={3} className="text-center text-muted-foreground">
                      No mappings yet. Add one above.
                    </TableCell>
                  </TableRow>
                ) : (
                  filtered.map((m) => (
                    <TableRow key={m.id}>
                      <TableCell className="font-mono text-sm">{m.invoice_product_name}</TableCell>
                      <TableCell>
                        <Badge variant="outline">{m.products?.name || "Unknown"}</Badge>
                      </TableCell>
                      <TableCell>
                        <Button size="icon" variant="ghost" onClick={() => handleDelete(m.id)}>
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
