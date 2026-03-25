import { useState, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { ProductCombobox } from "@/components/inventory/ProductCombobox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Upload, ClipboardPaste, Plus, Sparkles, Check, AlertTriangle,
  X, FileText, Loader2, ChefHat, Beaker, Link2,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useProducts } from "@/hooks/useInventory";
import { useAddRecipeIngredient } from "@/hooks/useRecipes";
import { extractPdfTextLayer } from "@/lib/pdfTextExtractor";

interface ParsedIngredient {
  raw_text: string;
  name: string;
  qty: number;
  unit: string;
  suggested_product_id: string | null;
  linked_product_id: string | null;
  confidence: number;
  review_status: "pending" | "confirmed" | "rejected";
}

interface ParsedRecipe {
  ingredients: ParsedIngredient[];
  instructions: string[];
  notes: string[];
}

interface Props {
  recipeId: string;
  onComplete: () => void;
  onManual?: () => void;
}

export function RecipeImportWorkflow({ recipeId, onComplete, onManual }: Props) {
  const { data: products = [] } = useProducts();
  const addIngredient = useAddRecipeIngredient();

  const [mode, setMode] = useState<"choose" | "paste" | "upload" | "manual">("choose");
  const [pasteText, setPasteText] = useState("");
  const [isParsing, setIsParsing] = useState(false);
  const [parsed, setParsed] = useState<ParsedRecipe | null>(null);
  const [editInstructions, setEditInstructions] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const activeProducts = products.filter((p) => p.is_active);

  const handleParse = useCallback(async (text: string) => {
    if (!text.trim()) { toast.error("Please enter recipe text"); return; }
    setIsParsing(true);
    try {
      const productData = activeProducts.map((p) => ({
        id: p.id, name: p.name, display_name: p.display_name, base_unit: p.base_unit,
      }));

      const { data, error } = await supabase.functions.invoke("parse-recipe", {
        body: { text, products: productData },
      });

      if (error) throw error;
      if (data.error) throw new Error(data.error);

      const result: ParsedRecipe = {
        ingredients: (data.ingredients || []).map((ing: any) => ({
          ...ing,
          linked_product_id: ing.suggested_product_id && ing.confidence >= 0.7 ? ing.suggested_product_id : null,
          review_status: ing.suggested_product_id && ing.confidence >= 0.7 ? "confirmed" : "pending",
        })),
        instructions: data.instructions || [],
        notes: data.notes || [],
      };

      setParsed(result);
      setEditInstructions(result.instructions.join("\n"));
      setEditNotes(result.notes.join("\n"));
      toast.success(`Parsed ${result.ingredients.length} ingredients`);
    } catch (e: any) {
      toast.error(e.message || "Failed to parse recipe");
    } finally {
      setIsParsing(false);
    }
  }, [activeProducts]);

  const handleFileUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const ext = file.name.split(".").pop()?.toLowerCase();

    if (ext === "csv" || ext === "txt") {
      const text = await file.text();
      setPasteText(text);
      setMode("paste");
      handleParse(text);
    } else if (ext === "pdf") {
      setIsParsing(true);
      try {
        const pages = await extractPdfTextLayer(file);
        const text = pages.map((p) => p.tokens.map((t) => t.text).join(" ")).join("\n");
        setPasteText(text);
        handleParse(text);
      } catch (err: any) {
        toast.error("Failed to extract PDF text");
        setIsParsing(false);
      }
    } else {
      toast.error("Unsupported file type. Use CSV, TXT, or PDF.");
    }
    e.target.value = "";
  }, [handleParse]);

  const updateIngredientLink = (idx: number, productId: string | null) => {
    if (!parsed) return;
    const updated = [...parsed.ingredients];
    updated[idx] = {
      ...updated[idx],
      linked_product_id: productId,
      review_status: productId ? "confirmed" : "pending",
    };
    setParsed({ ...parsed, ingredients: updated });
  };

  const removeIngredient = (idx: number) => {
    if (!parsed) return;
    const updated = parsed.ingredients.filter((_, i) => i !== idx);
    setParsed({ ...parsed, ingredients: updated });
  };

  const handleSaveToRecipe = async () => {
    if (!parsed) return;

    const unlinked = parsed.ingredients.filter((i) => !i.linked_product_id);
    if (unlinked.length > 0) {
      toast.error(`${unlinked.length} ingredient(s) still need to be linked to inventory`);
      return;
    }

    setIsSaving(true);
    try {
      // Save each ingredient to the recipe
      for (const ing of parsed.ingredients) {
        await addIngredient.mutateAsync({
          recipe_id: recipeId,
          product_id: ing.linked_product_id,
          quantity: ing.qty,
          unit: ing.unit,
        });
      }

      // Store the import record
      await supabase.from("recipe_imports").insert({
        recipe_id: recipeId,
        source_type: mode === "upload" ? "file" : "text",
        original_text: pasteText,
        ai_parse_status: "parsed",
        parsed_instructions: editInstructions || null,
        parsed_notes: editNotes || null,
      });

      toast.success("Recipe ingredients saved successfully!");
      onComplete();
    } catch (e: any) {
      toast.error(e.message || "Failed to save");
    } finally {
      setIsSaving(false);
    }
  };

  const linkedCount = parsed?.ingredients.filter((i) => i.linked_product_id).length || 0;
  const totalCount = parsed?.ingredients.length || 0;

  // ─── Choose Mode ───
  if (mode === "choose" && !parsed) {
    return (
      <div className="py-6 text-center space-y-4">
        <Beaker className="h-8 w-8 mx-auto opacity-40 text-primary" />
        <div>
          <p className="font-medium text-foreground">No ingredients yet</p>
          <p className="text-xs text-muted-foreground mt-1 max-w-md mx-auto">
            Import a recipe from file or pasted text. AI will extract the ingredients and preparation steps.
            Then link each ingredient to your inventory products.
          </p>
        </div>
        <div className="flex justify-center gap-3 flex-wrap">
          <Button variant="outline" onClick={() => setMode("upload")} className="gap-2">
            <Upload className="h-4 w-4" /> Upload File
          </Button>
          <Button variant="outline" onClick={() => setMode("paste")} className="gap-2">
            <ClipboardPaste className="h-4 w-4" /> Paste Text
          </Button>
          <Button variant="outline" onClick={() => { if (onManual) onManual(); else onComplete(); }} className="gap-2">
            <Plus className="h-4 w-4" /> Add Manually
          </Button>
        </div>
      </div>
    );
  }

  // ─── Upload Mode ───
  if (mode === "upload" && !parsed) {
    return (
      <div className="space-y-4 py-4">
        <div className="border-2 border-dashed border-border rounded-lg p-8 text-center">
          <Upload className="h-8 w-8 mx-auto mb-3 text-muted-foreground" />
          <p className="font-medium text-foreground mb-1">Upload CSV, TXT, or PDF</p>
          <p className="text-xs text-muted-foreground mb-4">
            The file should contain ingredient names, quantities, and units.
          </p>
          <div className="flex justify-center gap-2">
            <label>
              <input type="file" accept=".csv,.txt,.pdf" onChange={handleFileUpload} className="hidden" />
              <Button variant="default" className="gap-2 cursor-pointer" asChild>
                <span><FileText className="h-4 w-4" /> Choose File</span>
              </Button>
            </label>
            <Button variant="ghost" onClick={() => setMode("choose")}>Cancel</Button>
          </div>
        </div>
        {isParsing && (
          <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> AI is parsing your recipe…
          </div>
        )}
      </div>
    );
  }

  // ─── Paste Mode ───
  if (mode === "paste" && !parsed) {
    return (
      <div className="space-y-4 py-4">
        <div>
          <Label className="text-sm font-medium">Paste your recipe below</Label>
          <Textarea
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            onKeyDown={(e) => {
              // Prevent any parent form submission on Enter
              if (e.key === "Enter" && !e.shiftKey) {
                e.stopPropagation();
              }
            }}
            placeholder={`1 kg flour\n300 g maizena\n85 g salt\n25 g black pepper\n5 g sodium bicarbonate\n4.5 cans beer\n1 litre sparkling water\n1 tbsp honey\n\nMix dry ingredients first.\nAdd cold beer and whisk.\nAdd sparkling water last.\n\nNote: All ingredients must be cold.`}
            rows={10}
            className="font-mono text-sm"
          />
        </div>
        <div className="flex gap-2">
          <Button
            type="button"
            onClick={() => {
              console.log("Parse button clicked, text length:", pasteText.length);
              handleParse(pasteText);
            }}
            disabled={!pasteText.trim() || isParsing}
            className="gap-2"
          >
            {isParsing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {isParsing ? "Parsing…" : "Parse Recipe with AI"}
          </Button>
          <Button type="button" variant="ghost" onClick={() => { setMode("choose"); setPasteText(""); }}>Cancel</Button>
        </div>
      </div>
    );
  }

  // ─── Review Parsed Results ───
  if (parsed) {
    return (
      <div className="space-y-4">
        {/* Summary bar */}
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <ChefHat className="h-4 w-4 text-primary" />
            <span className="text-sm font-medium">
              {linkedCount}/{totalCount} ingredients linked
            </span>
            {linkedCount === totalCount ? (
              <Badge className="text-[10px] bg-green-600">✓ Ready</Badge>
            ) : (
              <Badge variant="destructive" className="text-[10px]">
                {totalCount - linkedCount} missing
              </Badge>
            )}
          </div>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" onClick={() => { setParsed(null); setMode("choose"); }}>
              Start Over
            </Button>
            <Button size="sm" onClick={handleSaveToRecipe} disabled={isSaving || linkedCount !== totalCount} className="gap-1">
              {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
              Save to Recipe
            </Button>
          </div>
        </div>

        {/* Ingredient table */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Parsed Ingredients</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              {/* Header */}
              <div className="grid grid-cols-[1fr_80px_60px_1fr_80px_36px] gap-2 text-[10px] font-medium text-muted-foreground uppercase tracking-wider px-4 py-2 border-b bg-muted/30">
                <span>Parsed Name</span>
                <span className="text-right">Qty</span>
                <span>Unit</span>
                <span>Inventory Link</span>
                <span>Status</span>
                <span />
              </div>
              {/* Rows */}
              {parsed.ingredients.map((ing, idx) => {
                const isLinked = !!ing.linked_product_id;
                const hasSuggestion = !!ing.suggested_product_id;

                return (
                  <div key={idx} className={`grid grid-cols-[1fr_80px_60px_1fr_80px_36px] gap-2 items-center px-4 py-2.5 border-b text-sm ${idx % 2 === 0 ? "bg-muted/10" : ""}`}>
                    <div className="min-w-0">
                      <span className="font-medium text-foreground block truncate">{ing.name}</span>
                      {ing.raw_text !== ing.name && (
                        <span className="text-[10px] text-muted-foreground block truncate">{ing.raw_text}</span>
                      )}
                    </div>

                    <Input
                      type="number"
                      step="0.01"
                      value={ing.qty}
                      onChange={(e) => {
                        const updated = [...parsed.ingredients];
                        updated[idx] = { ...updated[idx], qty: parseFloat(e.target.value) || 0 };
                        setParsed({ ...parsed, ingredients: updated });
                      }}
                      className="h-8 text-right text-xs"
                    />

                    <Input
                      value={ing.unit}
                      onChange={(e) => {
                        const updated = [...parsed.ingredients];
                        updated[idx] = { ...updated[idx], unit: e.target.value };
                        setParsed({ ...parsed, ingredients: updated });
                      }}
                      className="h-8 text-xs"
                    />

                    <ProductCombobox
                      products={activeProducts}
                      value={ing.linked_product_id}
                      onValueChange={(v) => updateIngredientLink(idx, v)}
                      placeholder="Select product…"
                      triggerClassName={!isLinked ? "border-destructive/50" : "border-green-500/50"}
                    />

                    <div>
                      {isLinked ? (
                        <Badge className="text-[10px] bg-green-600 gap-0.5">
                          <Link2 className="h-2.5 w-2.5" /> linked
                        </Badge>
                      ) : hasSuggestion ? (
                        <Badge variant="secondary" className="text-[10px] gap-0.5">
                          <AlertTriangle className="h-2.5 w-2.5" /> review
                        </Badge>
                      ) : (
                        <Badge variant="destructive" className="text-[10px] gap-0.5">
                          <X className="h-2.5 w-2.5" /> missing
                        </Badge>
                      )}
                    </div>

                    <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => removeIngredient(idx)}>
                      <X className="h-3 w-3 text-destructive" />
                    </Button>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>

        {/* Instructions */}
        {(parsed.instructions.length > 0 || editInstructions) && (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">📋 Preparation Steps</CardTitle>
            </CardHeader>
            <CardContent>
              <Textarea
                value={editInstructions}
                onChange={(e) => setEditInstructions(e.target.value)}
                rows={4}
                className="text-sm"
                placeholder="Preparation steps…"
              />
            </CardContent>
          </Card>
        )}

        {/* Notes */}
        {(parsed.notes.length > 0 || editNotes) && (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">⚠️ Important Notes</CardTitle>
            </CardHeader>
            <CardContent>
              <Textarea
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                rows={3}
                className="text-sm"
                placeholder="Important notes, temperature requirements, tips…"
              />
            </CardContent>
          </Card>
        )}
      </div>
    );
  }

  return null;
}
