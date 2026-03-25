import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Plus, Trash2, UtensilsCrossed, Link2 } from "lucide-react";
import { toast } from "sonner";
import {
  useMenuItems,
  useCreateMenuItem,
  useUpdateMenuItem,
  useDeleteMenuItem,
  useRecipes,
} from "@/hooks/useRecipes";

export function MenuItemManager() {
  const { data: items = [], isLoading } = useMenuItems();
  const { data: recipes = [] } = useRecipes();
  const createItem = useCreateMenuItem();
  const updateItem = useUpdateMenuItem();
  const deleteItem = useDeleteMenuItem();

  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState("");
  const [posCode, setPosCode] = useState("");
  const [category, setCategory] = useState("");
  const [salesPrice, setSalesPrice] = useState("");
  const [recipeId, setRecipeId] = useState<string>("");

  const handleCreate = async () => {
    if (!name.trim()) return;
    try {
      await createItem.mutateAsync({
        name: name.trim(),
        pos_code: posCode || undefined,
        category: category || undefined,
        sales_price: salesPrice ? parseFloat(salesPrice) : undefined,
        recipe_id: recipeId || undefined,
      });
      setName("");
      setPosCode("");
      setCategory("");
      setSalesPrice("");
      setRecipeId("");
      setShowCreate(false);
      toast.success("Menu item created");
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const handleLinkRecipe = async (itemId: string, newRecipeId: string | null) => {
    try {
      await updateItem.mutateAsync({ id: itemId, recipe_id: newRecipeId });
      toast.success("Recipe linked");
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this menu item?")) return;
    try {
      await deleteItem.mutateAsync(id);
      toast.success("Deleted");
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold flex items-center gap-2">
          <UtensilsCrossed className="h-5 w-5" /> Menu Items
        </h2>
        <Dialog open={showCreate} onOpenChange={setShowCreate}>
          <DialogTrigger asChild>
            <Button size="sm"><Plus className="h-4 w-4 mr-1" /> New Item</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Create Menu Item</DialogTitle></DialogHeader>
            <div className="space-y-3">
              <div>
                <Label>Name</Label>
                <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Fish & Chips" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>POS Code</Label>
                  <Input value={posCode} onChange={(e) => setPosCode(e.target.value)} placeholder="Optional" />
                </div>
                <div>
                  <Label>Category</Label>
                  <Input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Main course" />
                </div>
              </div>
              <div>
                <Label>Sales Price (DKK)</Label>
                <Input type="number" value={salesPrice} onChange={(e) => setSalesPrice(e.target.value)} placeholder="0.00" />
              </div>
              <div>
                <Label>Linked Recipe</Label>
                <Select value={recipeId} onValueChange={setRecipeId}>
                  <SelectTrigger><SelectValue placeholder="Select recipe (optional)" /></SelectTrigger>
                  <SelectContent>
                    {recipes.filter((r) => r.is_active).map((r) => (
                      <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button onClick={handleCreate} disabled={!name.trim() || createItem.isPending} className="w-full">
                Create
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : items.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center text-muted-foreground">
            No menu items yet. Create items and link them to recipes for theoretical consumption tracking.
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>POS Code</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Price</TableHead>
                  <TableHead>Recipe</TableHead>
                  <TableHead className="w-10"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="font-medium">{item.name}</TableCell>
                    <TableCell className="text-muted-foreground text-sm">{item.pos_code || "—"}</TableCell>
                    <TableCell>{item.category || "—"}</TableCell>
                    <TableCell>{item.sales_price ? `${item.sales_price} DKK` : "—"}</TableCell>
                    <TableCell>
                      <Select
                        value={item.recipe_id || "none"}
                        onValueChange={(v) => handleLinkRecipe(item.id, v === "none" ? null : v)}
                      >
                        <SelectTrigger className="h-8 w-40">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">No recipe</SelectItem>
                          {recipes.filter((r) => r.is_active).map((r) => (
                            <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </TableCell>
                    <TableCell>
                      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => handleDelete(item.id)}>
                        <Trash2 className="h-3.5 w-3.5 text-destructive" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
