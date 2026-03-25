import { useState, useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Switch } from "@/components/ui/switch";
import {
  Plus, Trash2, ChefHat, Package, Link2, Save, AlertTriangle,
  Eye, Edit2, ArrowLeft, Beaker, Upload, MapPin,
} from "lucide-react";
import { RecipeImportWorkflow } from "./RecipeImportWorkflow";
import { toast } from "sonner";
import {
  useRecipes,
  useCreateRecipe,
  useUpdateRecipe,
  useDeleteRecipe,
  useRecipeIngredients,
  useAddRecipeIngredient,
  useUpdateRecipeIngredient,
  useDeleteRecipeIngredient,
  Recipe,
  RecipeIngredient,
} from "@/hooks/useRecipes";
import { useProducts } from "@/hooks/useInventory";
import { useLocationsNew } from "@/hooks/useLocationsNew";
import { useAllLocationRecipes, useToggleLocationRecipe } from "@/hooks/useLocationRecipes";
import { Checkbox } from "@/components/ui/checkbox";


// ─── Recipe List ───

export function RecipeManager() {
  const { data: recipes = [], isLoading } = useRecipes();
  const createRecipe = useCreateRecipe();
  const deleteRecipe = useDeleteRecipe();

  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [newType, setNewType] = useState<"portion" | "batch">("portion");
  const [newYieldQty, setNewYieldQty] = useState("1");
  const [newYieldUnit, setNewYieldUnit] = useState("portion");
  const [newYieldPortions, setNewYieldPortions] = useState("");
  const [newNotes, setNewNotes] = useState("");
  const [selectedRecipeId, setSelectedRecipeId] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<"all" | "portion" | "batch">("all");

  const handleCreate = async () => {
    if (!newName.trim()) return;
    try {
      const created = await createRecipe.mutateAsync({
        name: newName.trim(),
        type: newType,
        yield_qty: parseFloat(newYieldQty) || 1,
        yield_unit: newType === "batch" ? "batch" : newYieldUnit,
        yield_portions: newYieldPortions ? parseFloat(newYieldPortions) : undefined,
        notes: newNotes || undefined,
      });
      setNewName(""); setNewType("portion"); setNewYieldQty("1");
      setNewYieldUnit("portion"); setNewYieldPortions(""); setNewNotes("");
      setShowCreate(false);
      setSelectedRecipeId(created.id);
      toast.success("Recipe created — now add ingredients");
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this recipe and all its ingredients?")) return;
    try {
      await deleteRecipe.mutateAsync(id);
      if (selectedRecipeId === id) setSelectedRecipeId(null);
      toast.success("Recipe deleted");
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  if (selectedRecipeId) {
    return (
      <RecipeDetail
        recipeId={selectedRecipeId}
        recipe={recipes.find((r) => r.id === selectedRecipeId)}
        allRecipes={recipes}
        onBack={() => setSelectedRecipeId(null)}
      />
    );
  }

  const filteredRecipes = typeFilter === "all" ? recipes : recipes.filter((r) => r.type === typeFilter);
  const batchCount = recipes.filter((r) => r.type === "batch").length;
  const portionCount = recipes.filter((r) => r.type === "portion").length;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold flex items-center gap-2">
          <ChefHat className="h-5 w-5 text-primary" /> Recipes / BOM
        </h2>
        <Dialog open={showCreate} onOpenChange={setShowCreate}>
          <DialogTrigger asChild>
            <Button size="sm"><Plus className="h-4 w-4 mr-1" /> New Recipe</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Create Recipe</DialogTitle></DialogHeader>
            <div className="space-y-3">
              <div>
                <Label>Name</Label>
                <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="e.g. Fish & Chips or Beer Batter" />
              </div>
              <div>
                <Label>Type</Label>
                <Select value={newType} onValueChange={(v) => setNewType(v as any)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="portion">🍽️ Portion (per serving)</SelectItem>
                    <SelectItem value="batch">🪣 Batch (bulk production)</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-[10px] text-muted-foreground mt-1">
                  {newType === "batch"
                    ? "Batch = bulk recipe (e.g. batter, sauce) used inside portion recipes"
                    : "Portion = what customers order (e.g. Fish & Chips)"}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Yield Qty</Label>
                  <Input type="number" value={newYieldQty} onChange={(e) => setNewYieldQty(e.target.value)} />
                </div>
                <div>
                  <Label>Yield Unit</Label>
                  <Input
                    value={newType === "batch" ? "batch" : newYieldUnit}
                    onChange={(e) => setNewYieldUnit(e.target.value)}
                    placeholder="portion"
                    disabled={newType === "batch"}
                  />
                </div>
              </div>
              {newType === "batch" && (
                <div>
                  <Label>Portions per batch <span className="text-destructive">*</span></Label>
                  <Input type="number" value={newYieldPortions} onChange={(e) => setNewYieldPortions(e.target.value)} placeholder="e.g. 80" />
                  <p className="text-[10px] text-muted-foreground mt-1">How many servings does 1 batch produce?</p>
                </div>
              )}
              <div>
                <Label>Staff Notes</Label>
                <Textarea value={newNotes} onChange={(e) => setNewNotes(e.target.value)} placeholder="e.g. All ingredients must be cold. Use cold bowl." rows={2} />
              </div>
              <Button onClick={handleCreate} disabled={!newName.trim() || createRecipe.isPending || (newType === "batch" && !newYieldPortions)} className="w-full">
                Create & Add Ingredients
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {/* Filter bar */}
      <div className="flex gap-1.5">
        {([
          { key: "all" as const, label: `All (${recipes.length})` },
          { key: "portion" as const, label: `🍽️ Portion (${portionCount})` },
          { key: "batch" as const, label: `🪣 Batch (${batchCount})` },
        ]).map(({ key, label }) => (
          <Button key={key} size="sm" variant={typeFilter === key ? "default" : "outline"} onClick={() => setTypeFilter(key)} className="text-xs">
            {label}
          </Button>
        ))}
      </div>

      {isLoading ? (
        <p className="text-muted-foreground text-sm">Loading recipes…</p>
      ) : filteredRecipes.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center text-muted-foreground">
            <ChefHat className="h-8 w-8 mx-auto mb-2 opacity-40" />
            <p className="font-medium">No recipes yet</p>
            <p className="text-xs mt-1">Create your first recipe to enable prep lists and consumption tracking.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {filteredRecipes.map((r) => (
            <RecipeCard key={r.id} recipe={r} onClick={() => setSelectedRecipeId(r.id)} onDelete={() => handleDelete(r.id)} />
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Recipe Card ───

function RecipeCard({ recipe: r, onClick, onDelete }: { recipe: Recipe; onClick: () => void; onDelete: () => void }) {
  return (
    <Card className="cursor-pointer hover:border-primary/50 transition-colors group" onClick={onClick}>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base flex items-center gap-2">
            <span>{r.type === "batch" ? "🪣" : "🍽️"}</span>
            {r.name}
          </CardTitle>
          <div className="flex items-center gap-1">
            {!r.is_active && <Badge variant="secondary" className="text-[10px]">Draft</Badge>}
            <Button variant="ghost" size="icon" className="h-7 w-7 opacity-0 group-hover:opacity-100 transition-opacity"
              onClick={(e) => { e.stopPropagation(); onDelete(); }}>
              <Trash2 className="h-3.5 w-3.5 text-destructive" />
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="pt-0">
        <div className="flex items-center gap-2 flex-wrap">
          <Badge variant={r.type === "batch" ? "default" : "secondary"} className="text-[10px]">
            {r.type}
          </Badge>
          <span className="text-xs text-muted-foreground">
            {r.yield_qty} {r.yield_unit}
            {r.type === "batch" && r.yield_portions ? ` → ${r.yield_portions} portions` : ""}
          </span>
        </div>
        {r.notes && (
          <p className="text-xs text-muted-foreground mt-1 line-clamp-1">📋 {r.notes}</p>
        )}
      </CardContent>
    </Card>
  );
}

// ─── Recipe Detail ───

function RecipeDetail({ recipeId, recipe, allRecipes, onBack }: {
  recipeId: string; recipe?: Recipe; allRecipes: Recipe[]; onBack: () => void;
}) {
  const { data: ingredients = [], isLoading } = useRecipeIngredients(recipeId);
  const [showImport, setShowImport] = useState(false);
  const [importDismissed, setImportDismissed] = useState(false);
  const { data: products = [] } = useProducts();
  const addIngredient = useAddRecipeIngredient();
  const deleteIngredient = useDeleteRecipeIngredient();
  const updateRecipe = useUpdateRecipe();

  // Location assignment
  const { data: locations = [] } = useLocationsNew();
  const { data: allLocationRecipes = [] } = useAllLocationRecipes();
  const toggleLocationRecipe = useToggleLocationRecipe();
  const recipeLocationIds = allLocationRecipes.filter(lr => lr.recipe_id === recipeId).map(lr => lr.location_id);
  const restaurantLocations = locations.filter(l => l.type === "restaurant");

  const [showAdd, setShowAdd] = useState(false);
  const [ingredientType, setIngredientType] = useState<"product" | "sub_recipe">("product");
  const [productId, setProductId] = useState("");
  const [subRecipeId, setSubRecipeId] = useState("");
  const [qty, setQty] = useState("");
  const [unit, setUnit] = useState("");
  const [prepLoss, setPrepLoss] = useState("");
  const [ingNotes, setIngNotes] = useState("");

  // Editable header fields
  const [editingHeader, setEditingHeader] = useState(false);
  const [editName, setEditName] = useState(recipe?.name || "");
  const [editType, setEditType] = useState(recipe?.type || "portion");
  const [editYieldQty, setEditYieldQty] = useState(String(recipe?.yield_qty || 1));
  const [editYieldUnit, setEditYieldUnit] = useState(recipe?.yield_unit || "portion");
  const [editYieldPortions, setEditYieldPortions] = useState(String(recipe?.yield_portions || ""));
  const [editNotes, setEditNotes] = useState(recipe?.notes || "");
  const [editActive, setEditActive] = useState(recipe?.is_active ?? true);

  const availableSubRecipes = allRecipes.filter((r) => r.id !== recipeId && r.type === "batch");

  // Unlinked ingredient warning
  const unlinkedCount = ingredients.filter((i) => !i.product_id && !i.sub_recipe_id).length;

  // Live preview: per-portion breakdown
  const preview = useMemo(() => {
    if (!recipe || ingredients.length === 0) return null;
    const yieldQty = recipe.yield_qty || 1;
    return ingredients.map((ing) => {
      const isSubRecipe = !!ing.sub_recipe_id;
      const name = isSubRecipe
        ? (ing.recipes as any)?.name || "Sub-recipe"
        : ing.products?.display_name || ing.products?.name || "Unknown";
      const perPortion = ing.quantity / yieldQty;
      const loss = 1 + (Number(ing.prep_loss_pct || 0) / 100);
      return {
        name,
        isSubRecipe,
        perPortion: Math.round(perPortion * 10000) / 10000,
        perPortionWithLoss: Math.round(perPortion * loss * 10000) / 10000,
        unit: ing.unit,
        totalQty: ing.quantity,
      };
    });
  }, [recipe, ingredients]);

  const handleAdd = async () => {
    if (ingredientType === "product" && (!productId || !qty || !unit)) return;
    if (ingredientType === "sub_recipe" && (!subRecipeId || !qty || !unit)) return;
    try {
      await addIngredient.mutateAsync({
        recipe_id: recipeId,
        product_id: ingredientType === "product" ? productId : undefined,
        sub_recipe_id: ingredientType === "sub_recipe" ? subRecipeId : undefined,
        quantity: parseFloat(qty),
        unit,
        prep_loss_pct: prepLoss ? parseFloat(prepLoss) : undefined,
        notes: ingNotes || undefined,
      });
      setProductId(""); setSubRecipeId(""); setQty(""); setUnit(""); setPrepLoss(""); setIngNotes("");
      setShowAdd(false);
      toast.success("Ingredient added");
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const handleRemove = async (id: string) => {
    try {
      await deleteIngredient.mutateAsync({ id, recipe_id: recipeId });
      toast.success("Ingredient removed");
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const handleSaveHeader = async () => {
    try {
      await updateRecipe.mutateAsync({
        id: recipeId,
        name: editName,
        type: editType,
        yield_qty: parseFloat(editYieldQty) || 1,
        yield_unit: editType === "batch" ? "batch" : editYieldUnit,
        yield_portions: editYieldPortions ? parseFloat(editYieldPortions) : null,
        notes: editNotes || null,
        is_active: editActive,
      });
      setEditingHeader(false);
      toast.success("Recipe updated");
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const handleActivate = async () => {
    if (unlinkedCount > 0) {
      toast.error("Cannot activate: some ingredients are not linked to inventory");
      return;
    }
    if (ingredients.length === 0) {
      toast.error("Cannot activate: recipe has no ingredients");
      return;
    }
    try {
      await updateRecipe.mutateAsync({ id: recipeId, is_active: true });
      toast.success("Recipe activated ✓");
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  return (
    <div className="space-y-4">
      {/* Back + Title */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={onBack}>
            <ArrowLeft className="h-4 w-4 mr-1" /> Back
          </Button>
          <h2 className="text-lg font-semibold flex items-center gap-2">
            {recipe?.type === "batch" ? "🪣" : "🍽️"} {recipe?.name || "Recipe"}
          </h2>
        </div>
        <div className="flex items-center gap-2">
          {!recipe?.is_active && (
            <Button size="sm" onClick={handleActivate} disabled={updateRecipe.isPending}>
              <Save className="h-4 w-4 mr-1" /> Save & Activate
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={() => setEditingHeader(!editingHeader)}>
            <Edit2 className="h-3.5 w-3.5 mr-1" /> Edit
          </Button>
        </div>
      </div>

      {/* Recipe Header - View/Edit */}
      <Card>
        <CardContent className="pt-4">
          {editingHeader ? (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs">Name</Label>
                  <Input value={editName} onChange={(e) => setEditName(e.target.value)} />
                </div>
                <div>
                  <Label className="text-xs">Type</Label>
                  <Select value={editType} onValueChange={setEditType}>
                    <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="portion">🍽️ Portion</SelectItem>
                      <SelectItem value="batch">🪣 Batch</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <Label className="text-xs">Yield Qty</Label>
                  <Input type="number" value={editYieldQty} onChange={(e) => setEditYieldQty(e.target.value)} className="h-9" />
                </div>
                <div>
                  <Label className="text-xs">Yield Unit</Label>
                  <Input value={editType === "batch" ? "batch" : editYieldUnit} onChange={(e) => setEditYieldUnit(e.target.value)} disabled={editType === "batch"} className="h-9" />
                </div>
                {editType === "batch" && (
                  <div>
                    <Label className="text-xs">Portions/batch</Label>
                    <Input type="number" value={editYieldPortions} onChange={(e) => setEditYieldPortions(e.target.value)} className="h-9" />
                  </div>
                )}
              </div>
              <div>
                <Label className="text-xs">Staff Notes & Instructions</Label>
                <Textarea value={editNotes} onChange={(e) => setEditNotes(e.target.value)} rows={3}
                  placeholder="Preparation steps, temperature notes, tips for staff..." />
              </div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Switch checked={editActive} onCheckedChange={setEditActive} />
                  <Label className="text-xs">{editActive ? "Active" : "Draft"}</Label>
                </div>
                <div className="flex gap-2">
                  <Button variant="ghost" size="sm" onClick={() => setEditingHeader(false)}>Cancel</Button>
                  <Button size="sm" onClick={handleSaveHeader} disabled={updateRecipe.isPending}>
                    <Save className="h-3.5 w-3.5 mr-1" /> Save
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                <Badge variant={recipe?.type === "batch" ? "default" : "secondary"}>{recipe?.type}</Badge>
                <Badge variant="outline">
                  {recipe?.yield_qty} {recipe?.yield_unit}
                  {recipe?.type === "batch" && recipe?.yield_portions ? ` → ${recipe.yield_portions} portions` : ""}
                </Badge>
                <Badge variant={recipe?.is_active ? "default" : "secondary"} className="text-[10px]">
                  {recipe?.is_active ? "✓ Active" : "Draft"}
                </Badge>
              </div>
              {recipe?.notes && (
                <div className="rounded-md bg-muted/50 border border-border p-3 mt-2">
                  <p className="text-xs font-medium text-foreground mb-1">📋 Staff Notes & Instructions</p>
                  <p className="text-sm text-muted-foreground whitespace-pre-wrap">{recipe.notes}</p>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Location Assignment */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base flex items-center gap-2">
            <MapPin className="h-4 w-4" /> Active at Locations
            <Badge variant="secondary" className="text-[10px]">{recipeLocationIds.length}</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {restaurantLocations.length === 0 ? (
            <p className="text-xs text-muted-foreground">No locations found</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {restaurantLocations.map((loc) => {
                const isEnabled = recipeLocationIds.includes(loc.id);
                return (
                  <label key={loc.id} className="flex items-center gap-2 rounded-md border px-3 py-2 cursor-pointer hover:bg-muted/50 transition-colors">
                    <Checkbox
                      checked={isEnabled}
                      onCheckedChange={(checked) => {
                        toggleLocationRecipe.mutate({
                          locationId: loc.id,
                          recipeId,
                          enabled: !!checked,
                        });
                      }}
                    />
                    <span className="text-sm">{loc.name}</span>
                  </label>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {unlinkedCount > 0 && (
        <div className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm">
          <AlertTriangle className="h-4 w-4 text-destructive shrink-0" />
          <span className="text-destructive">{unlinkedCount} ingredient(s) not linked to inventory — stock will not deduct</span>
        </div>
      )}

      {/* Ingredient Table */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base flex items-center gap-2">
              <Package className="h-4 w-4" /> Ingredients
              <Badge variant="secondary" className="text-[10px]">{ingredients.length}</Badge>
            </CardTitle>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => setShowImport(!showImport)} className="gap-1">
                <Upload className="h-3.5 w-3.5" /> Import
              </Button>
              <Dialog open={showAdd} onOpenChange={setShowAdd}>
                <DialogTrigger asChild>
                  <Button size="sm"><Plus className="h-4 w-4 mr-1" /> Add Ingredient</Button>
                </DialogTrigger>
              <DialogContent>
                <DialogHeader><DialogTitle>Add Ingredient</DialogTitle></DialogHeader>
                <div className="space-y-3">
                  <div>
                    <Label className="text-xs">Type</Label>
                    <Tabs value={ingredientType} onValueChange={(v) => setIngredientType(v as any)}>
                      <TabsList className="grid w-full grid-cols-2">
                        <TabsTrigger value="product" className="gap-1 text-xs">
                          <Package className="h-3 w-3" /> Raw Product
                        </TabsTrigger>
                        <TabsTrigger value="sub_recipe" className="gap-1 text-xs" disabled={availableSubRecipes.length === 0}>
                          <Link2 className="h-3 w-3" /> Sub-Recipe
                        </TabsTrigger>
                      </TabsList>
                    </Tabs>
                  </div>

                  {ingredientType === "product" ? (
                    <div>
                      <Label className="text-xs">Inventory Product</Label>
                      <Select value={productId} onValueChange={setProductId}>
                        <SelectTrigger><SelectValue placeholder="Search product..." /></SelectTrigger>
                        <SelectContent>
                          {products.filter((p) => p.is_active).map((p) => (
                            <SelectItem key={p.id} value={p.id}>
                              {p.display_name || p.name}
                              {p.base_unit ? ` (${p.base_unit})` : ""}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  ) : (
                    <div>
                      <Label className="text-xs">Batch Recipe</Label>
                      <Select value={subRecipeId} onValueChange={(v) => { setSubRecipeId(v); setUnit("batch"); }}>
                        <SelectTrigger><SelectValue placeholder="Select batch recipe" /></SelectTrigger>
                        <SelectContent>
                          {availableSubRecipes.map((r) => (
                            <SelectItem key={r.id} value={r.id}>
                              🪣 {r.name} ({r.yield_portions ? `${r.yield_portions} portions` : r.yield_unit})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <p className="text-[10px] text-muted-foreground mt-1">
                        Tip: Use fraction per portion. E.g. 1 batch ÷ 80 portions = 0.0125
                      </p>
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <Label className="text-xs">Quantity</Label>
                      <Input type="number" step="0.0001" value={qty} onChange={(e) => setQty(e.target.value)}
                        placeholder={ingredientType === "sub_recipe" ? "0.0125" : "140"} className="h-9" />
                    </div>
                    <div>
                      <Label className="text-xs">Unit</Label>
                      <Input value={unit} onChange={(e) => setUnit(e.target.value)}
                        placeholder={ingredientType === "sub_recipe" ? "batch" : "g"} className="h-9" />
                    </div>
                    <div>
                      <Label className="text-xs">Prep Loss %</Label>
                      <Input type="number" value={prepLoss} onChange={(e) => setPrepLoss(e.target.value)} placeholder="0" className="h-9" />
                    </div>
                  </div>

                  <div>
                    <Label className="text-xs">Notes (optional)</Label>
                    <Input value={ingNotes} onChange={(e) => setIngNotes(e.target.value)} placeholder="e.g. must be cold" className="h-9" />
                  </div>

                  <Button onClick={handleAdd}
                    disabled={(ingredientType === "product" && (!productId || !qty || !unit)) ||
                      (ingredientType === "sub_recipe" && (!subRecipeId || !qty || !unit)) ||
                      addIngredient.isPending}
                    className="w-full">
                    Add Ingredient
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading && ingredients.length === 0 ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : ingredients.length === 0 && !importDismissed ? (
            <RecipeImportWorkflow key={recipeId} recipeId={recipeId} onComplete={() => setImportDismissed(true)} onManual={() => { setImportDismissed(true); setShowAdd(true); }} />
          ) : ingredients.length === 0 && importDismissed ? (
            <div className="py-6 text-center text-muted-foreground">
              <p className="text-sm">Click <strong>+ Add Ingredient</strong> above to add items, or <strong>Import</strong> to use AI parsing.</p>
              <Button variant="link" size="sm" className="mt-2" onClick={() => setImportDismissed(false)}>
                ← Back to import options
              </Button>
            </div>
          ) : (
            <>
              {showImport && (
                <div className="mb-4 border-b pb-4">
                  <RecipeImportWorkflow recipeId={recipeId} onComplete={() => setShowImport(false)} />
                </div>
              )}
              <div className="overflow-x-auto">
              {/* Table header */}
              <div className="grid grid-cols-[1fr_100px_60px_60px_50px_36px] gap-1 text-[10px] font-medium text-muted-foreground uppercase tracking-wider px-2 pb-1.5 border-b">
                <span>Ingredient</span>
                <span className="text-right">Linked to</span>
                <span className="text-right">Qty</span>
                <span className="text-right">Unit</span>
                <span className="text-right">Loss%</span>
                <span />
              </div>
              {/* Rows */}
              {ingredients.map((ing, i) => {
                const isSubRecipe = !!ing.sub_recipe_id;
                const isLinked = !!ing.product_id || !!ing.sub_recipe_id;
                const displayName = isSubRecipe
                  ? (ing.recipes as any)?.name || "Sub-recipe"
                  : ing.products?.display_name || ing.products?.name || "—";
                const linkLabel = isSubRecipe ? "🪣 Sub-recipe" : isLinked ? "✓ Linked" : "⚠️ Not linked";

                return (
                  <div key={ing.id} className={`grid grid-cols-[1fr_100px_60px_60px_50px_36px] gap-1 items-center px-2 py-2 text-sm rounded-sm ${i % 2 === 0 ? "bg-muted/30" : ""}`}>
                    <div className="flex items-center gap-1.5 min-w-0">
                      {isSubRecipe && <Link2 className="h-3 w-3 text-primary shrink-0" />}
                      <span className={`truncate font-medium ${isSubRecipe ? "text-primary" : "text-foreground"}`}>
                        {displayName}
                      </span>
                      {ing.notes && <span className="text-[10px] text-muted-foreground truncate">({ing.notes})</span>}
                    </div>
                    <span className={`text-right text-xs ${isLinked ? "text-muted-foreground" : "text-destructive font-medium"}`}>
                      {linkLabel}
                    </span>
                    <span className="text-right font-mono text-foreground">{ing.quantity}</span>
                    <span className="text-right text-muted-foreground">{ing.unit}</span>
                    <span className="text-right text-muted-foreground">{ing.prep_loss_pct || "—"}</span>
                    <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => handleRemove(ing.id)}>
                      <Trash2 className="h-3 w-3 text-destructive" />
                    </Button>
                  </div>
                );
              })}
             </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Live Preview */}
      {preview && preview.length > 0 && (
        <Card className="border-primary/20">
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <Eye className="h-4 w-4 text-primary" /> Per-Portion Preview
              {recipe?.type === "batch" && recipe.yield_portions && (
                <span className="text-xs text-muted-foreground font-normal">
                  (1 batch ÷ {recipe.yield_portions} portions)
                </span>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-[1fr_80px_60px] gap-1 text-[10px] font-medium text-muted-foreground uppercase tracking-wider px-2 pb-1 border-b">
              <span>Ingredient</span>
              <span className="text-right">Per Portion</span>
              <span className="text-right">Unit</span>
            </div>
            {preview.map((p, i) => (
              <div key={i} className={`grid grid-cols-[1fr_80px_60px] gap-1 items-center px-2 py-1.5 text-sm rounded-sm ${i % 2 === 0 ? "bg-muted/30" : ""}`}>
                <span className={`font-medium ${p.isSubRecipe ? "text-primary" : "text-foreground"}`}>
                  {p.isSubRecipe ? `🪣 ${p.name}` : p.name}
                </span>
                <span className="text-right font-mono text-primary font-semibold">{p.perPortionWithLoss}</span>
                <span className="text-right text-muted-foreground">{p.unit}</span>
              </div>
            ))}
            <p className="text-[10px] text-muted-foreground mt-2 px-2">
              * Quantities include prep loss. When 1 item is sold, these amounts are deducted from inventory.
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
