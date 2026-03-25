import { useEffect, useState, useMemo, useCallback, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { ProductCombobox } from "@/components/inventory/ProductCombobox";
import {
  Popover, PopoverContent, PopoverTrigger,
} from "@/components/ui/popover";
import {
  Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from "@/components/ui/command";
import {
  Collapsible, CollapsibleContent, CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  CheckCircle, AlertTriangle, Lock, Unlock, ArrowLeft, FileText,
  PanelLeftClose, PanelLeft, Eye, EyeOff, XCircle, Copy, Trash2, Plus,
  ShieldCheck, ShieldAlert, Loader2, Lightbulb, Package, Wrench,
} from "lucide-react";
import { PdfCanvasViewer } from "@/components/PdfCanvasViewer";
import { toast } from "sonner";
import { resolveToBaseUnit } from "@/lib/packConversions";
import { detectPackaging, normalizePurchaseLine } from "@/lib/parsePackaging";
import { useSupplierPackagingRules, findPackagingRuleByDescription, useCreatePackagingRule } from "@/hooks/usePackagingRules";
import { InvoiceLineResolverModal, type ResolverLineItem } from "@/components/purchases/InvoiceLineResolverModal";
import { supabase } from "@/integrations/supabase/client";
import { useSuppliers, useCreateSupplier, useCreatePurchase } from "@/hooks/usePurchases";
import { useCostCenters } from "@/hooks/useCostCenters";
import { useUnits, useProducts, findOrCreateProduct, findUnitByCode } from "@/hooks/useInventory";
import { useInvoiceUnits, normalizeUnit } from "@/hooks/useInvoiceUnits";
import { useAuth } from "@/hooks/useAuth";
import { batchLookupSupplierCodes, descriptionKey } from "@/hooks/useSupplierProductMap";
import { useSupplierPriceStats } from "@/hooks/useSupplierPriceHistory";
import {
  analyzeRows, rankSuspiciousRows, reconciliationSummary,
  type RowAnalysis, type RowSuggestion,
} from "@/lib/invoiceRowValidation";

interface LineItem {
  description: string;
  producer?: string | null;
  product_code?: string | null;
  quantity?: number | null;
  unit?: string | null;
  raw_unit?: string | null;
  normalized_unit?: string | null;
  unit_category?: string | null;
  unit_price?: number | null;
  discount?: number | null;
  total_price?: number | null;
  cost_center_id?: string | null;
  is_vat?: boolean;
  is_non_inventory?: boolean;
  manual_product_id?: string | null;
  storage_type?: string | null;
  gross_weight?: number | null;
  net_weight?: number | null;
}

/** Patterns that indicate a line is a fee/service, not an inventory product */
const NON_INVENTORY_PATTERNS = [
  /\blevering\b/i, /\bfragt\b/i, /\btransport\b/i, /\bforsendelse\b/i,
  /\bgebyr\b/i, /\bservice\b/i, /\bdelivery\b/i, /\bshipping\b/i,
  /\bfreight\b/i, /\bhandling\b/i, /\bpant\b/i, /\bemballage\b/i,
  /\bradgiver\b/i, /\bpalle\s*leje\b/i, /\bpalleleje\b/i,
  /\bfragtmænd\b/i, /\bfragtmand\b/i, /\bpost\s*nord\b/i, /\bgls\b/i,
  /\bdao\b/i, /\bbring\b/i,
];

function isNonInventoryLine(description: string): boolean {
  return NON_INVENTORY_PATTERNS.some((p) => p.test(description));
}

interface ExtractionResult {
  supplier_name?: string;
  supplier_cvr?: string;
  invoice_number?: string;
  invoice_date?: string;
  subtotal?: number;
  vat_amount?: number;
  total_amount?: number;
  category?: string;
  notes?: string;
  line_items?: LineItem[];
  confidence?: Record<string, number>;
}

type RowFlag = { index: number; type: "error" | "warning"; message: string };
type ServerFlag = { line_index: number; type: "error" | "warning"; message: string; field?: string };

type ReviewStatus = "draft_review" | "needs_correction" | "ready_to_confirm" | "confirmed";

// Normalize Danish characters for location matching (ø→o, å→a, æ→ae)
const normalizeDanish = (s: string) =>
  s.toLowerCase().replace(/ø/g, "o").replace(/å/g, "a").replace(/æ/g, "ae");

const findCostCenter = (costCenters: any[], locationName: string) =>
  costCenters.find((cc: any) => {
    const a = normalizeDanish(cc.name);
    const b = normalizeDanish(locationName);
    return a.includes(b) || b.includes(a);
  });

const BASE_UNITS = new Set(["kg", "g", "liter", "litre", "l", "ml", "pcs", "piece", "pieces"]);

const SUPPLIER_UNIT_MAP: Record<string, string> = {
  kg: "kg", g: "g", l: "l", ml: "ml",
  stk: "pcs", bo: "bottle", dåse: "can", dase: "can",
  pakke: "pack", pkg: "pack", bakke: "tray",
  bg: "bag", krt: "carton", kasse: "case", ks: "case", sa: "sack", ps: "pcs",
  fl: "bottle", bt: "bunch", bk: "tray",
  æsk: "box", sæk: "sack", dk: "canister", pk: "pack",
  bdt: "bunch", ds: "can", pose: "bag",
  pcs: "pcs", bottle: "bottle", can: "can", bag: "bag",
  carton: "carton", case: "case", sack: "sack", tray: "tray", pack: "pack",
  box: "box", bunch: "bunch", canister: "canister", pallet: "pallet",
  kolli: "kolli", kol: "kolli",
};

/** Strip size/grade prefixes and weight ranges to get a canonical product name. */
function stripLeadingSupplierPrefix(desc: string): string {
  const trimmed = desc.trim();

  const colonPrefixed = trimmed.match(/^([a-z0-9\s\-\/]{2,32})\s*:\s*(.+)$/i);
  if (colonPrefixed) {
    const prefix = colonPrefixed[1];
    const rest = colonPrefixed[2];
    if (/\d/.test(prefix) && rest?.trim()) return rest.trim();
  }

  return trimmed.replace(/^\s*(?:\d{3,}\s+){1,3}(?=[a-zæøåäö])/i, "").trim();
}

/** Strip size/grade prefixes and weight ranges to get a canonical product name. */
function normalizeDescriptionKey(desc: string): string {
  const cleaned = stripLeadingSupplierPrefix(desc);
  return cleaned
    .toLowerCase()
    .replace(/^\s*\d[\d\/\+\-]*\s*(gr|g)\b\s*/i, "")
    .replace(/\d[\d\/\+\-]*\s*(gr|g)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Levenshtein-based string similarity (0-1) */
function stringSimilarity(a: string, b: string): number {
  const la = a.toLowerCase().trim();
  const lb = b.toLowerCase().trim();
  if (la === lb) return 1;
  const maxLen = Math.max(la.length, lb.length);
  if (maxLen === 0) return 1;
  // Simple Levenshtein
  const matrix: number[][] = [];
  for (let i = 0; i <= la.length; i++) { matrix[i] = [i]; }
  for (let j = 0; j <= lb.length; j++) { matrix[0][j] = j; }
  for (let i = 1; i <= la.length; i++) {
    for (let j = 1; j <= lb.length; j++) {
      const cost = la[i - 1] === lb[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(matrix[i - 1][j] + 1, matrix[i][j - 1] + 1, matrix[i - 1][j - 1] + cost);
    }
  }
  return 1 - matrix[la.length][lb.length] / maxLen;
}

interface ProductMatchSuggestion {
  lineIndex: number;
  lineDescription: string;
  matchedProduct: { id: string; name: string; display_name: string | null; supplier_code: string | null };
  similarity: number;
}

/** Extract significant words (>2 chars) from a description for similarity matching */
function getSignificantWords(desc: string): Set<string> {
  const cleaned = stripLeadingSupplierPrefix(desc);
  return new Set(
    cleaned.toLowerCase()
      .replace(/[^a-zæøå0-9\s]/gi, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2 && !/^\d+$/.test(w)) // skip pure numbers (codes like 13008)
  );
}

function getLineLookupKeys(line: Pick<LineItem, "product_code" | "description">): string[] {
  const code = line.product_code?.trim();
  const desc = line.description?.trim();
  const descLookup = desc ? descriptionKey(desc) : "";
  return [...new Set([code, descLookup].filter((k): k is string => Boolean(k)))];
}

const MIN_FUZZY_SHARED_WORDS = 3;
const MIN_FUZZY_OVERLAP_RATIO = 0.8;
const MIN_MAPPING_SELF_CONSISTENCY = 0.8;

/** Find the best fuzzy match from a map using word overlap (≥3 shared words, ≥80% overlap) */
function fuzzyMapLookup<T>(desc: string, map: Map<string, T>): T | undefined {
  const words = getSignificantWords(desc);
  if (words.size < MIN_FUZZY_SHARED_WORDS) return undefined;
  let bestMatch: T | undefined;
  let bestScore = 0;
  for (const [key, value] of map.entries()) {
    const keyWords = getSignificantWords(key);
    if (keyWords.size === 0) continue;
    let shared = 0;
    words.forEach((w) => { if (keyWords.has(w)) shared++; });
    if (shared < MIN_FUZZY_SHARED_WORDS) continue; // require at least 3 shared words
    const score = shared / Math.min(words.size, keyWords.size);
    if (score >= MIN_FUZZY_OVERLAP_RATIO && score > bestScore) {
      bestScore = score;
      bestMatch = value;
    }
  }
  return bestMatch;
}

/** Calculate word overlap ratio between two descriptions */
function wordOverlap(a: string, b: string): number {
  const wordsA = getSignificantWords(a);
  const wordsB = getSignificantWords(b);
  if (wordsA.size === 0 || wordsB.size === 0) return 0;
  let shared = 0;
  wordsA.forEach((w) => { if (wordsB.has(w)) shared++; });
  return shared / Math.min(wordsA.size, wordsB.size);
}

function isMappingConsistent(
  lineDescription: string,
  mappedProductName: string | null | undefined,
  hasStrongSupplierCode: boolean,
): boolean {
  if (hasStrongSupplierCode) return true;
  if (!mappedProductName) return false;
  return wordOverlap(lineDescription, mappedProductName) >= MIN_MAPPING_SELF_CONSISTENCY;
}

export interface MergeSuggestion {
  indices: number[];
  reason: string;
  mergeKey: string;
}

/** Detect if a description is a pure size/grade sub-line (e.g. "1000/+gr.", "300-600 gr") */
function isSizeVariantLine(desc: string): boolean {
  const stripped = desc.trim().replace(/[.\s]+$/, "");
  // Pure size patterns: "1000/+gr", "300-600 gr", "200/300gr", "1000+"
  return /^\d[\d\/\+\-\s,]*\s*(gr|g|kg)?\.?$/i.test(stripped);
}

/** Find groups of lines that could be the same product (by code, description, or word overlap) */
function findMergeSuggestions(lines: LineItem[]): MergeSuggestion[] {
  const groups = new Map<string, number[]>(); // mergeKey → line indices

  // Pass 1: group by supplier code
  lines.forEach((li, i) => {
    const code = li.product_code?.trim();
    if (code) {
      const key = `code:${code}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(i);
    }
  });

  // Pass 2: detect parent→child size variant patterns
  // A short size-only line following a long product description = same product
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].is_vat) continue;
    if (!isSizeVariantLine(lines[i].description)) continue;
    
    // Look backwards for the nearest non-VAT, non-size parent line
    let parentIdx = -1;
    for (let j = i - 1; j >= 0; j--) {
      if (lines[j].is_vat) continue;
      if (isSizeVariantLine(lines[j].description)) {
        // Another size line — they share the same parent, keep looking
        continue;
      }
      parentIdx = j;
      break;
    }
    
    if (parentIdx >= 0) {
      const key = `parent:${parentIdx}`;
      if (!groups.has(key)) groups.set(key, [parentIdx]);
      const arr = groups.get(key)!;
      if (!arr.includes(i)) arr.push(i);
    }
  }

  // Pass 3: group by normalized description (for long descriptions)
  const alreadyGroupedByParent = new Set<number>();
  groups.forEach((indices, key) => {
    if (key.startsWith("parent:") && indices.length > 1) {
      indices.forEach((i) => alreadyGroupedByParent.add(i));
    }
  });

  lines.forEach((li, i) => {
    if (li.is_vat || alreadyGroupedByParent.has(i)) return;
    const code = li.product_code?.trim();
    if (code && groups.has(`code:${code}`) && groups.get(`code:${code}`)!.length > 1) return;

    const descKey = normalizeDescriptionKey(li.description);
    if (descKey.length > 20) {
      const key = `desc:${descKey}`;
      if (!groups.has(key)) groups.set(key, []);
      const arr = groups.get(key)!;
      if (!arr.includes(i)) arr.push(i);
    }
  });

  // Pass 4: word overlap for remaining unmatched lines
  const alreadyGrouped = new Set<number>();
  groups.forEach((indices) => {
    if (indices.length > 1) indices.forEach((i) => alreadyGrouped.add(i));
  });

  const ungrouped = lines
    .map((li, i) => ({ li, i }))
    .filter(({ li, i }) => !li.is_vat && !alreadyGrouped.has(i) && li.description.length > 10);

  for (let a = 0; a < ungrouped.length; a++) {
    for (let b = a + 1; b < ungrouped.length; b++) {
      const overlap = wordOverlap(ungrouped[a].li.description, ungrouped[b].li.description);
      if (overlap >= 0.6) {
        const key = `overlap:${ungrouped[a].i}-${ungrouped[b].i}`;
        groups.set(key, [ungrouped[a].i, ungrouped[b].i]);
      }
    }
  }

  // Build suggestions from groups with 2+ members
  const suggestions: MergeSuggestion[] = [];
  groups.forEach((indices, key) => {
    if (indices.length < 2) return;
    const reason = key.startsWith("code:")
      ? `Same supplier code: ${key.slice(5)}`
      : key.startsWith("parent:")
        ? "Size variant sub-lines of the same product"
        : key.startsWith("desc:")
          ? "Same product description (size variants)"
          : "Similar product names (word overlap ≥60%)";
    suggestions.push({ indices, reason, mergeKey: key });
  });

  return suggestions;
}

/** Merge specific line indices into one, summing qty/total */
function mergeLines(lines: LineItem[], indices: number[]): LineItem[] {
  if (indices.length < 2) return lines;
  const sorted = [...indices].sort((a, b) => a - b);
  const target = { ...lines[sorted[0]] };

  for (let k = 1; k < sorted.length; k++) {
    const li = lines[sorted[k]];
    target.quantity = (target.quantity || 0) + (li.quantity || 0);
    target.total_price = (target.total_price || 0) + (li.total_price || 0);
    if (target.quantity && target.quantity > 0) {
      target.unit_price = Math.round(((target.total_price || 0) / target.quantity) * 100) / 100;
    }
    target.discount = (target.discount || 0) + (li.discount || 0);
    if (!target.product_code && li.product_code) target.product_code = li.product_code;
  }

  const removeSet = new Set(sorted.slice(1));
  return lines.map((li, i) => (i === sorted[0] ? target : li)).filter((_, i) => !removeSet.has(i));
}

export default function InvoiceReview() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const scopedLocation = searchParams.get("location") || undefined;

  // Load data from sessionStorage (set by InvoiceBot before navigating here)
  const [extraction, setExtraction] = useState<ExtractionResult | null>(null);
  const [lineItems, setLineItems] = useState<LineItem[]>([]);
  const [matchedSupplierId, setMatchedSupplierId] = useState<string | null>(null);
  const [pendingSupplier, setPendingSupplier] = useState<{ name: string; cvr: string | null } | null>(null);
  const [extractionMeta, setExtractionMeta] = useState<{ model: string; extraction_version: string } | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [fileBlob, setFileBlob] = useState<Blob | null>(null);
  const [serverFlags, setServerFlags] = useState<ServerFlag[]>([]);
  const [fileName, setFileName] = useState<string>("");
  const [documentSource, setDocumentSource] = useState<"invoice" | "weborder">("invoice");

  const [isEditing, setIsEditing] = useState(false);
  const [showOriginal, setShowOriginal] = useState(true);
  const [originalLineItems, setOriginalLineItems] = useState<LineItem[]>([]);
  const [selectedCategory, setSelectedCategory] = useState("");
  const [customCategories, setCustomCategories] = useState<string[]>([]);
  const [supplierSearch, setSupplierSearch] = useState("");
  const [categorySearch, setCategorySearch] = useState("");
  const [creatingSupplier, setCreatingSupplier] = useState(false);
  const [selectedVenue, setSelectedVenue] = useState("");
  const [saving, setSaving] = useState(false);
  const [reviewStatus, setReviewStatus] = useState<ReviewStatus>("draft_review");
  const [mergeSuggestions, setMergeSuggestions] = useState<MergeSuggestion[]>([]);
  const [forceConfirm, setForceConfirm] = useState(false);
  const [productMatchSuggestions, setProductMatchSuggestions] = useState<ProductMatchSuggestion[]>([]);
  const { data: suppliers = [] } = useSuppliers();
  const matchedSupplier = useMemo(() => suppliers.find((s) => s.id === matchedSupplierId), [suppliers, matchedSupplierId]);
  const stkIsPack = matchedSupplier?.stk_is_pack === true;
  const { data: costCenters = [] } = useCostCenters();
  const { data: dbUnits = [] } = useUnits();
  const { data: unitDictionary = [] } = useInvoiceUnits();
  const { data: allProducts = [], isFetched: productsFetched } = useProducts();
  const createSupplier = useCreateSupplier();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { data: priceStatsData } = useSupplierPriceStats(matchedSupplierId);
  const priceStatsByProductId = (priceStatsData as any)?.byProductId as Record<string, import("@/hooks/useSupplierPriceHistory").PriceStats> | undefined;
  const priceStatsByCode = (priceStatsData as any)?.byCode as Record<string, import("@/hooks/useSupplierPriceHistory").PriceStats> | undefined;
  const { data: packagingRules = [] } = useSupplierPackagingRules(matchedSupplierId);

  // Track supplier code mapping state
  const [supplierCodeMap, setSupplierCodeMap] = useState<Map<string, { inventory_product_id: string; mapping_id: string }>>(new Map());
  const [unmappedCodes, setUnmappedCodes] = useState<{ code: string; description: string; lineIndex: number }[]>([]);
  const [codeMapLoaded, setCodeMapLoaded] = useState(false);
  const [inlineConversion, setInlineConversion] = useState<{ productId: string; unit: string; description: string } | null>(null);
  const [inlineConvQty, setInlineConvQty] = useState("");
  const [inlineMapping, setInlineMapping] = useState<{ index: number; description: string; unit: string } | null>(null);
  const [inlineMappingProductId, setInlineMappingProductId] = useState<string | null>(null);
  const [resolverModalLine, setResolverModalLine] = useState<ResolverLineItem | null>(null);
  const { data: activePackConversions = [], isLoading: packConversionsLoading } = useQuery({
    queryKey: ["active_pack_conversions"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("product_pack_conversions")
        .select("product_id, normalized_unit, base_unit, quantity_per_pack, supplier_id")
        .eq("is_active", true);
      if (error) throw error;
      return data || [];
    },
    staleTime: 60_000,
  });

  // Load extraction data from sessionStorage on mount
  useEffect(() => {
    try {
      const stored = sessionStorage.getItem("invoiceReviewData");
      if (!stored) {
        toast.error("No invoice data found. Please upload an invoice first.");
        navigate("/purchases" + (scopedLocation ? `?location=${encodeURIComponent(scopedLocation)}` : ""));
        return;
      }
      const data = JSON.parse(stored);
      const ext: ExtractionResult = data.extraction;
      setExtraction(ext);
      setExtractionMeta(data.meta || null);
      setMatchedSupplierId(data.matchedSupplierId || null);
      setPendingSupplier(data.pendingSupplier || null);
      // Smart default: use supplier's default_category if OCR didn't extract one
      const supplierId = data.matchedSupplierId;
      const supplierObj = supplierId ? (suppliers || []).find((s: any) => s.id === supplierId) : null;
      const effectiveCategory = ext.category || supplierObj?.default_category || "Other";
      setSelectedCategory(effectiveCategory);
      setFileName(data.fileName || "invoice");
      setDocumentSource(data.documentSource || "invoice");

      // Load server-side validation flags
      if (data.validation?.flags) {
        setServerFlags(data.validation.flags);
      }

      // Build line items
      const rawLines: LineItem[] = (ext.line_items || []).map((li: any) => ({
        ...li,
        raw_unit: li.raw_unit || li.unit || null,
        normalized_unit: li.normalized_unit || null,
        unit_category: li.unit_category || null,
        cost_center_id: null,
        is_non_inventory: isNonInventoryLine(li.description || ""),
      }));

      // Detect merge suggestions instead of auto-merging
      setLineItems(rawLines);
      setOriginalLineItems(JSON.parse(JSON.stringify(rawLines)));

      // Find merge candidates
      const suggestions = findMergeSuggestions(rawLines);
      if (suggestions.length > 0) {
        setMergeSuggestions(suggestions);
      }

      // Preview URL — convert data URI to blob URL (Chrome blocks data: in iframes)
      if (data.fileBase64 && data.fileMimeType) {
        const byteChars = atob(data.fileBase64);
        const byteArr = new Uint8Array(byteChars.length);
        for (let i = 0; i < byteChars.length; i++) byteArr[i] = byteChars.charCodeAt(i);
        const blob = new Blob([byteArr], { type: data.fileMimeType });
        setPreviewUrl(URL.createObjectURL(blob));
        setFileBlob(blob);
      } else if (data.previewDataUrl) {
        setPreviewUrl(data.previewDataUrl);
      }

      // fileBlob already set above
    } catch (e) {
      console.error("Failed to load invoice review data:", e);
      toast.error("Failed to load invoice data.");
      navigate("/purchases");
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Re-normalize units against the invoice_units dictionary once it loads
  useEffect(() => {
    if (unitDictionary.length === 0 || lineItems.length === 0) return;
    let changed = false;
    const updated = lineItems.map((li) => {
      if (li.normalized_unit) return li; // already normalized
      const raw = li.raw_unit || li.unit;
      if (!raw) return li;
      const match = normalizeUnit(raw, unitDictionary, matchedSupplierId);
      if (match) {
        changed = true;
        return { ...li, normalized_unit: match.normalized_unit, unit_category: match.unit_category };
      }
      return li;
    });
    if (changed) {
      setLineItems(updated);
    }
  }, [unitDictionary, lineItems.length, matchedSupplierId]); // eslint-disable-line react-hooks/exhaustive-deps

  // ─── Auto-assign unique codes to lines missing product_code (visible during review) ───
  // Helper: treat null, undefined, empty, dashes, "N/A", "none" etc. as "no code"
  const isEffectivelyCodeless = (code: string | null | undefined): boolean => {
    if (!code) return true;
    const trimmed = code.trim();
    if (!trimmed) return true;
    // Common placeholder values from AI extraction
    if (/^[-–—]+$/.test(trimmed)) return true;
    if (/^(n\/?a|none|null|undefined)$/i.test(trimmed)) return true;
    return false;
  };

  const codesAssignedRef = useRef(false);
  useEffect(() => {
    if (codesAssignedRef.current || lineItems.length === 0 || !productsFetched) return;
    const codelessLines = lineItems
      .map((li, i) => ({ li, i }))
      .filter(({ li }) => !li.is_vat && isEffectivelyCodeless(li.product_code) &&
        !((li.product_code || "").toUpperCase() === "RABAT") &&
        !/^(rabat|samlet\s*rabat|mængderabat|discount)/i.test(li.description.trim()));
    console.log(`[AutoCode] lineItems=${lineItems.length}, codeless=${codelessLines.length}, productsFetched=${productsFetched}, products=${allProducts.length}`);
    if (codelessLines.length === 0) {
      console.log("[AutoCode] No codeless lines found. Product codes:", lineItems.map(li => `"${li.product_code}"`).join(", "));
      return;
    }

    (async () => {
      const { data: globalCodes } = await supabase
        .from("supplier_product_map")
        .select("supplier_product_code");
      const usedNums = new Set<number>([0, 1, 2, 3, 6, 20, 40]); // reserved
      (globalCodes || []).forEach((row) => {
        const n = parseInt(row.supplier_product_code, 10);
        if (!isNaN(n)) usedNums.add(n);
      });
      lineItems.forEach((li) => {
        const n = parseInt(li.product_code || "", 10);
        if (!isNaN(n)) usedNums.add(n);
      });

      // Check for near-identical existing products (99%+) for codeless lines
      const suggestions: ProductMatchSuggestion[] = [];
      const linesWithSuggestions = new Set<number>();

      if (allProducts.length > 0) {
        for (const { li, i } of codelessLines) {
          let bestMatch: typeof allProducts[0] | null = null;
          let bestSim = 0;
          for (const prod of allProducts) {
            const prodName = prod.display_name || prod.name;
            const sim = stringSimilarity(li.description, prodName);
            if (sim > bestSim) {
              bestSim = sim;
              bestMatch = prod;
            }
          }
          if (bestMatch && bestSim >= 0.99) {
            suggestions.push({
              lineIndex: i,
              lineDescription: li.description,
              matchedProduct: {
                id: bestMatch.id,
                name: bestMatch.name,
                display_name: bestMatch.display_name || null,
                supplier_code: (bestMatch as any).supplier_code || null,
              },
              similarity: Math.round(bestSim * 100),
            });
            linesWithSuggestions.add(i);
          }
        }
      }

      if (suggestions.length > 0) {
        setProductMatchSuggestions(suggestions);
      }

      // Auto-assign codes only to lines WITHOUT a match suggestion
      // IMPORTANT: Lines with identical descriptions get the SAME code to avoid duplicates
      let nextCode = 4;
      let changed = false;
      const descCodeMap = new Map<string, string>(); // descriptionKey → assigned code
      const updated = lineItems.map((li, idx) => {
        if (li.is_vat) return li;
        if ((li.product_code || "").toUpperCase() === "RABAT" || /^(rabat|samlet\s*rabat|mængderabat|discount)/i.test(li.description.trim())) return li;
        if (!isEffectivelyCodeless(li.product_code)) return li; // already has a real code
        if (linesWithSuggestions.has(idx)) return li; // wait for user to confirm match
        
        // Check if another line with the same description already got a code
        const dk = descriptionKey(li.description);
        if (descCodeMap.has(dk)) {
          changed = true;
          return { ...li, product_code: descCodeMap.get(dk)! };
        }
        
        while (usedNums.has(nextCode)) nextCode++;
        changed = true;
        const assignedCode = String(nextCode);
        usedNums.add(nextCode);
        descCodeMap.set(dk, assignedCode);
        nextCode++;
        return { ...li, product_code: assignedCode };
      });

      console.log(`[AutoCode] Assigned codes: changed=${changed}, suggestions=${suggestions.length}`);
      if (changed || suggestions.length > 0) {
        codesAssignedRef.current = true;
        setLineItems(updated);
      }
    })();
  }, [lineItems.length, allProducts.length, productsFetched]); // eslint-disable-line react-hooks/exhaustive-deps

  // ─── Supplier code mapping lookup (product codes + description fallback) ───
  useEffect(() => {
    if (!matchedSupplierId || lineItems.length === 0) return;
    // Build lookup keys: product code + normalized description key
    const keys: string[] = [];
    lineItems.forEach((li) => {
      if (li.is_vat) return;
      // Skip discount/rabat lines — they don't need product mapping
      if ((li.product_code || "").toUpperCase() === "RABAT" || /^(rabat|samlet\s*rabat|mængderabat|discount)/i.test(li.description.trim())) return;
      getLineLookupKeys(li).forEach((k) => keys.push(k));
    });
    if (keys.length === 0) {
      setCodeMapLoaded(true);
      return;
    }
    batchLookupSupplierCodes(matchedSupplierId, keys).then(async (map) => {
      // ─── Cross-reference: fetch all supplier mappings with names for fuzzy matching ───
      const { data: allMappings } = await supabase
        .from("supplier_product_map")
        .select("id, supplier_product_code, supplier_product_name, inventory_product_id, products(name, display_name)")
        .eq("supplier_id", matchedSupplierId);
      
      // Build a fuzzy lookup map: supplier_product_name → mapping
      const nameToMapping = new Map<string, { inventory_product_id: string; mapping_id: string }>();
      const mappingMeta = new Map<string, { productLabel: string }>();
      (allMappings || []).forEach((m: any) => {
        const productLabel = m.products?.display_name || m.products?.name || "";
        mappingMeta.set(m.id, { productLabel });
        if (m.supplier_product_name) {
          // Ignore historical bad mappings where supplier name and mapped product name disagree too much
          if (isMappingConsistent(m.supplier_product_name, productLabel, false)) {
            nameToMapping.set(m.supplier_product_name, {
              inventory_product_id: m.inventory_product_id,
              mapping_id: m.id,
            });
          }
        }
      });

      // For lines not found by exact code/key, try fuzzy word-overlap match
      lineItems.forEach((li) => {
        if (li.is_vat) return;
        const lookupKeys = getLineLookupKeys(li);
        if (lookupKeys.length === 0) return;

        const existing = lookupKeys
          .map((k) => map.get(k))
          .find((m): m is { inventory_product_id: string; mapping_id: string } => Boolean(m));

        const hasStrongCode = Boolean(li.product_code?.trim()) && !isEffectivelyCodeless(li.product_code);

        if (existing) {
          const existingMeta = mappingMeta.get(existing.mapping_id);
          const canUseExisting = isMappingConsistent(li.description, existingMeta?.productLabel, hasStrongCode);
          if (!canUseExisting) {
            // Skip inconsistent historical mapping and continue to stricter fuzzy fallback
          } else {
          lookupKeys.forEach((k) => {
            if (!map.has(k)) map.set(k, existing);
          });
          return;
          }
        }

        // Try fuzzy match against known supplier product names
        const fuzzyMatch = fuzzyMapLookup(li.description, nameToMapping);
        if (fuzzyMatch) {
          const fuzzyMeta = mappingMeta.get(fuzzyMatch.mapping_id);
          const canUseFuzzy = isMappingConsistent(li.description, fuzzyMeta?.productLabel, false);
          if (canUseFuzzy) {
            lookupKeys.forEach((k) => map.set(k, fuzzyMatch));
          }
        }
      });

      setSupplierCodeMap(map);
      setCodeMapLoaded(true);
      const unmapped: { code: string; description: string; lineIndex: number }[] = [];

      // Auto-fill storage_type from product master for mapped lines
      const mappedProductIds = [...new Set([...map.values()].map(m => m.inventory_product_id))];
      let productStorageTypes = new Map<string, string>();
      if (mappedProductIds.length > 0) {
        const { data: prods } = await supabase
          .from("products")
          .select("id, storage_type")
          .in("id", mappedProductIds)
          .not("storage_type", "is", null);
        (prods || []).forEach((p: any) => productStorageTypes.set(p.id, p.storage_type));
      }

      const updatedWithStorage = lineItems.map((li, i) => {
        if (li.is_vat || li.storage_type) return li;
        const mapping = getLineLookupKeys(li)
          .map((k) => map.get(k))
          .find((m): m is { inventory_product_id: string; mapping_id: string } => Boolean(m));
        if (mapping) {
          const st = productStorageTypes.get(mapping.inventory_product_id);
          if (st) return { ...li, storage_type: st };
        }
        return li;
      });
      if (updatedWithStorage.some((li, i) => li !== lineItems[i])) {
        setLineItems(updatedWithStorage);
      }

      lineItems.forEach((li, i) => {
        if (li.is_vat) return;
        if ((li.product_code || "").toUpperCase() === "RABAT" || /^(rabat|samlet\s*rabat|mængderabat|discount)/i.test(li.description.trim())) return;
        const lookupKeys = getLineLookupKeys(li);
        if (lookupKeys.length > 0 && !lookupKeys.some((k) => map.has(k))) {
          unmapped.push({ code: li.product_code?.trim() || lookupKeys[0], description: li.description, lineIndex: i });
        }
      });
      setUnmappedCodes(unmapped);
    });
  }, [matchedSupplierId, lineItems.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // Calculations
  const nonVatLines = lineItems.filter((li) => !li.is_vat);
  const lineSumExVat = nonVatLines.reduce((s, li) => s + (li.total_price || 0), 0);
  const isWeborder = documentSource === "weborder";
  // For weborders: override total with line sum, subtotal/vat not required
  const extractedSubtotal = isWeborder ? lineSumExVat : (extraction?.subtotal ?? null);
  const extractedVat = isWeborder ? null : (extraction?.vat_amount ?? null);
  const extractedTotal = isWeborder ? lineSumExVat : (extraction?.total_amount ?? null);

  // Validation checks
  const subtotalVsLines = extractedSubtotal != null ? Math.abs(lineSumExVat - extractedSubtotal) : null;
  const subtotalPlusVat = extractedSubtotal != null && extractedVat != null ? extractedSubtotal + extractedVat : null;
  const totalConsistency = subtotalPlusVat != null && extractedTotal != null ? Math.abs(subtotalPlusVat - extractedTotal) : null;
  // For web orders: compare lines sum to total_amount directly (no subtotal/vat breakdown)
  const isLineSumBalanced = extractedSubtotal != null
    ? (subtotalVsLines! <= 0.05)
    : (extractedTotal != null ? Math.abs(lineSumExVat - extractedTotal) <= 1.0 : false);
  const isTotalConsistent = totalConsistency != null ? totalConsistency <= 0.05 : true;

  const packConversionsByProduct = useMemo(() => {
    const grouped = new Map<string, any[]>();
    (activePackConversions || []).forEach((row: any) => {
      const productId = row.product_id;
      if (!grouped.has(productId)) grouped.set(productId, []);
      grouped.get(productId)!.push(row);
    });
    return grouped;
  }, [activePackConversions]);

  // Track lines that have been resolved via the resolver modal (packaging confirmed)
  const [resolvedLineIndices, setResolvedLineIndices] = useState<Set<number>>(new Set());

  const conversionValidationIssues = useMemo(() => {
    if (!codeMapLoaded) return [] as Array<{ index: number; description: string; unit: string; reason: "missing_mapping" | "missing_conversion"; productId: string | null }>;

    return nonVatLines
      .map((li, idx) => {
        if (li.is_non_inventory) return null;

        // If this line was resolved via the resolver modal, it's valid
        if (resolvedLineIndices.has(idx)) return null;

        const rawUnit = (li.unit || "pcs").toLowerCase().trim();
        const mappedUnit = SUPPLIER_UNIT_MAP[rawUnit] || rawUnit;

        // Lines already in base units are valid
        if (!stkIsPack || rawUnit !== "stk") {
          if (BASE_UNITS.has(rawUnit) || BASE_UNITS.has(mappedUnit)) return null;
        }

        // Check packaging detection — high confidence auto-resolves
        const detection = detectPackaging(li.description, li.unit || "pcs");
        if (detection.confidence >= 0.7 && detection.containsQty && detection.baseUnit) {
          return null;
        }

        // Check if a saved packaging rule exists by description pattern (no product_id needed)
        const existingRuleByDesc = packagingRules.find((r) => {
          if (!r.is_active) return false;
          const pattern = r.raw_description_pattern.toLowerCase().trim();
          const desc = li.description.toLowerCase().trim();
          return desc.includes(pattern) || pattern.includes(desc);
        });
        if (existingRuleByDesc) return null;

        // When supplier has stk_is_pack, treat "stk" as a pack unit requiring conversion
        const stkOverride = stkIsPack && (rawUnit === "stk" || mappedUnit === "pcs" && rawUnit === "stk");
        if (stkOverride) {
          const resolvedProductId = (() => {
            if (li.manual_product_id) return li.manual_product_id;
            const lookupKeys = getLineLookupKeys(li);
            const mapped = lookupKeys
              .map((k) => supplierCodeMap.get(k))
              .find((m): m is { inventory_product_id: string; mapping_id: string } => Boolean(m));
            if (mapped?.inventory_product_id) return mapped.inventory_product_id;
            const code = li.product_code?.trim();
            if (code) {
              const matchByCode = allProducts.find((p: any) => (p.supplier_code || "").trim() === code);
              if (matchByCode?.id) return matchByCode.id;
            }
            return null;
          })();
          if (resolvedProductId) {
            const productConversions = packConversionsByProduct.get(resolvedProductId) || [];
            const hasStk = productConversions.some((c: any) =>
              c.normalized_unit === "stk" || c.normalized_unit === "pcs" || c.normalized_unit === "piece"
            );
            if (hasStk) return null;
          }
        }

        // Try to resolve product for conversion check
        const resolvedProductId = (() => {
          if (li.manual_product_id) return li.manual_product_id;
          const lookupKeys = getLineLookupKeys(li);
          const mapped = lookupKeys
            .map((k) => supplierCodeMap.get(k))
            .find((m): m is { inventory_product_id: string; mapping_id: string } => Boolean(m));
          if (mapped?.inventory_product_id) return mapped.inventory_product_id;
          const code = li.product_code?.trim();
          if (code) {
            const matchByCode = allProducts.find((p: any) => (p.supplier_code || "").trim() === code);
            if (matchByCode?.id) return matchByCode.id;
          }
          return null;
        })();

        // Check if a saved packaging rule exists for supplier+product
        if (resolvedProductId) {
          const existingRule = packagingRules.find((r) =>
            r.product_id === resolvedProductId && r.is_active
          );
          if (existingRule) return null;

          const productConversions = packConversionsByProduct.get(resolvedProductId) || [];
          if (productConversions.length > 0) {
            const resolvedFromRaw = resolveToBaseUnit(rawUnit, 1, productConversions, matchedSupplierId);
            const resolvedFromMapped = mappedUnit !== rawUnit
              ? resolveToBaseUnit(mappedUnit, 1, productConversions, matchedSupplierId)
              : resolvedFromRaw;
            if (BASE_UNITS.has(resolvedFromRaw.unit) || BASE_UNITS.has(resolvedFromMapped.unit)) {
              return null;
            }
          }
        }

        // Line needs resolution — but reason differs based on whether product is found
        return {
          index: idx,
          description: li.description,
          unit: li.unit || "pcs",
          reason: resolvedProductId ? "missing_conversion" as const : "missing_mapping" as const,
          productId: resolvedProductId,
        };
      })
      .filter((x): x is { index: number; description: string; unit: string; reason: "missing_mapping" | "missing_conversion"; productId: string | null } => x !== null);
  }, [nonVatLines, codeMapLoaded, supplierCodeMap, allProducts, packConversionsByProduct, matchedSupplierId, stkIsPack, packagingRules, resolvedLineIndices]);

  const hasBlockingConversionIssues = conversionValidationIssues.length > 0;
  const canForceConfirm = !hasBlockingConversionIssues;

  // ─── Unit-cost sanity check ───
  const costAnomalies = useMemo(() => {
    if (!priceStatsByProductId && !priceStatsByCode) return [];
    if (!codeMapLoaded) return [];

    return nonVatLines
      .map((li, idx) => {
        if (!li.unit_price || li.unit_price <= 0) return null;
        if (li.is_non_inventory) return null;

        // Find matching stats via supplier code or mapped product
        let stats: import("@/hooks/useSupplierPriceHistory").PriceStats | undefined;
        const code = li.product_code?.trim();
        if (code && priceStatsByCode?.[code]) {
          stats = priceStatsByCode[code];
        }
        if (!stats) {
          const lookupKeys = getLineLookupKeys(li);
          const mapped = lookupKeys
            .map((k) => supplierCodeMap.get(k))
            .find((m): m is { inventory_product_id: string; mapping_id: string } => Boolean(m));
          if (mapped?.inventory_product_id && priceStatsByProductId?.[mapped.inventory_product_id]) {
            stats = priceStatsByProductId[mapped.inventory_product_id];
          }
        }

        if (!stats || stats.occurrence_count < 2 || stats.avg_price <= 0) return null;

        const ratio = li.unit_price / stats.avg_price;
        if (ratio > 3 || ratio < 0.33) {
          return {
            index: idx,
            description: li.description,
            currentCost: li.unit_price,
            expectedCost: stats.avg_price,
            ratio,
            typicalUnit: stats.typical_unit,
          };
        }
        return null;
      })
      .filter((x): x is { index: number; description: string; currentCost: number; expectedCost: number; ratio: number; typicalUnit: string | null } => x !== null);
  }, [nonVatLines, priceStatsByProductId, priceStatsByCode, codeMapLoaded, supplierCodeMap]);

  // Confidence
  const conf = extraction?.confidence || {};
  const headerConfidence = conf.supplier_name != null && conf.invoice_date != null && conf.total_amount != null
    ? Math.round(((conf.supplier_name as number) + (conf.invoice_date as number) + (conf.total_amount as number)) / 3 * 100)
    : null;

  // ─── Row-level analysis engine ───
  const rowAnalyses = useMemo(() => analyzeRows(lineItems, extractedSubtotal), [lineItems, extractedSubtotal]);
  const rankedSuspicious = useMemo(() => rankSuspiciousRows(rowAnalyses), [rowAnalyses]);
  const reconSummary = useMemo(
    () => reconciliationSummary(rowAnalyses, lineSumExVat, extractedSubtotal),
    [rowAnalyses, lineSumExVat, extractedSubtotal]
  );

  // Dynamic line confidence: average of per-row confidence scores from validation engine
  const lineConfidence = useMemo(() => {
    if (rowAnalyses.length === 0) return conf.line_items != null ? Math.round((conf.line_items as number) * 100) : null;
    const avg = rowAnalyses.reduce((s, a) => s + a.confidence, 0) / rowAnalyses.length;
    return Math.round(avg);
  }, [rowAnalyses, conf.line_items]);

  // Build lookup maps
  const analysisByRow = useMemo(() => {
    const map: Record<number, RowAnalysis> = {};
    rowAnalyses.forEach((a) => { map[a.index] = a; });
    return map;
  }, [rowAnalyses]);

  // Merge server-side flags into row issues
  const serverFlagsByRow = useMemo(() => {
    const map: Record<number, typeof serverFlags> = {};
    serverFlags.forEach((sf) => {
      if (sf.line_index >= 0) {
        if (!map[sf.line_index]) map[sf.line_index] = [];
        map[sf.line_index].push(sf);
      }
    });
    return map;
  }, [serverFlags]);

  const globalServerFlags = useMemo(() => serverFlags.filter((f) => f.line_index === -1), [serverFlags]);

  const suspiciousCount = rankedSuspicious.length;
  const hasMismatches = rankedSuspicious.some((a) => Math.abs(a.mismatchContribution) > 0.05);
  const mismatchSum = rankedSuspicious.reduce((s, a) => s + a.mismatchContribution, 0);

  // Can confirm? Web orders don't require subtotal/vat breakdown or zero suspicious
  const canConfirmNormally = isWeborder
    ? (lineItems.length > 0 && lineSumExVat > 0 && !hasBlockingConversionIssues)
    : (isLineSumBalanced && isTotalConsistent && suspiciousCount === 0 &&
       extractedSubtotal != null && extractedVat != null && extractedTotal != null && !hasBlockingConversionIssues);
  const canConfirm = canForceConfirm && (canConfirmNormally || forceConfirm);

  // Compute review status
  useEffect(() => {
    if (!extraction) return;
    if (reviewStatus === "confirmed") return;
    if (canConfirm) setReviewStatus("ready_to_confirm");
    else setReviewStatus("needs_correction");
  }, [canConfirm, extraction]); // eslint-disable-line react-hooks/exhaustive-deps

  // Track changed fields
  const getChangedFields = (index: number): Set<string> => {
    const changed = new Set<string>();
    if (!isEditing) return changed;
    const orig = originalLineItems[index];
    const curr = lineItems[index];
    if (!orig || !curr) return changed;
    if (orig.description !== curr.description) changed.add("description");
    if (orig.product_code !== curr.product_code) changed.add("product_code");
    if (orig.quantity !== curr.quantity) changed.add("quantity");
    if (orig.unit !== curr.unit) changed.add("unit");
    if (orig.unit_price !== curr.unit_price) changed.add("unit_price");
    if (orig.total_price !== curr.total_price) changed.add("total_price");
    return changed;
  };

  const updateLineItem = (index: number, field: keyof LineItem, value: any) => {
    setLineItems((prev) => prev.map((item, i) => (i === index ? { ...item, [field]: value } : item)));
  };
  const removeLineItem = (index: number) => setLineItems((prev) => prev.filter((_, i) => i !== index));
  const duplicateLineItem = (index: number) => {
    setLineItems((prev) => {
      const item = prev[index];
      const half = item.total_price ? Math.round((item.total_price / 2) * 100) / 100 : null;
      return [...prev.slice(0, index), { ...item, total_price: half }, { ...item, total_price: item.total_price ? Math.round((item.total_price - (half || 0)) * 100) / 100 : null, cost_center_id: null }, ...prev.slice(index + 1)];
    });
  };
  const addLineItem = () => setLineItems((prev) => [...prev, { description: "", quantity: null, unit: null, unit_price: null, total_price: null, cost_center_id: null }]);

  // Status display
  const statusLabels: Record<ReviewStatus, string> = {
    draft_review: "Draft OCR Review",
    needs_correction: "Needs Correction",
    ready_to_confirm: "Ready to Confirm",
    confirmed: "Confirmed & Posted",
  };
  const statusColors: Record<ReviewStatus, string> = {
    draft_review: "bg-muted text-muted-foreground border-border",
    needs_correction: "bg-destructive/10 text-destructive border-destructive/30",
    ready_to_confirm: "bg-green-500/10 text-green-700 dark:text-green-400 border-green-500/30",
    confirmed: "bg-green-500/10 text-green-700 dark:text-green-400 border-green-500/30",
  };

  const isPdf = fileName?.endsWith(".pdf");

  // --- Confirm & Save ---
  const handleConfirmAndSave = async () => {
    if (!extraction || (!canConfirmNormally && !forceConfirm)) return;

    // Need supplier
    if (!matchedSupplierId && pendingSupplier) {
      try {
        const newS = await createSupplier.mutateAsync({ name: pendingSupplier.name, cvr: pendingSupplier.cvr || undefined });
        setMatchedSupplierId(newS.id);
        setPendingSupplier(null);
        toast.success(`Supplier "${pendingSupplier.name}" created`);
      } catch {
        toast.error("Failed to create supplier");
        return;
      }
    }

    // Need venue
    if (!selectedVenue && scopedLocation) {
      const scopedCc = findCostCenter(costCenters, scopedLocation);
      if (scopedCc) {
        setSelectedVenue(scopedCc.name);
        setLineItems((prev) => prev.map((li) => ({ ...li, cost_center_id: li.cost_center_id || scopedCc.id })));
      }
    }

    // Check all lines have cost centers
    const unallocated = lineItems.filter((li) => !li.cost_center_id && !li.is_vat);
    if (unallocated.length > 0 && !scopedLocation) {
      toast.error(`${unallocated.length} line(s) need a cost center assigned.`);
      return;
    }

    // Assign scoped location to unallocated lines
    if (unallocated.length > 0 && scopedLocation) {
      const scopedCc = findCostCenter(costCenters, scopedLocation);
      if (scopedCc) {
        setLineItems((prev) => prev.map((li) => ({ ...li, cost_center_id: li.cost_center_id || scopedCc.id })));
      }
    }

    if (packConversionsLoading) {
      toast.error("Still loading packaging conversions. Please try again in a second.");
      return;
    }

    if (!codeMapLoaded) {
      toast.error("Still loading supplier mappings. Please try again in a second.");
      return;
    }

    if (conversionValidationIssues.length > 0) {
      toast.error(`Cannot confirm yet: ${conversionValidationIssues.length} line(s) are missing product mapping or packaging conversion.`);
      return;
    }

    setSaving(true);
    try {
      // Upload attachment
      let attachment_url: string | undefined;
      if (fileBlob) {
        const ext = fileName.split(".").pop() || "pdf";
        const path = `${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
        const { error } = await supabase.storage.from("invoice-attachments").upload(path, fileBlob);
        if (error) throw new Error("Failed to upload attachment");
        attachment_url = path;
      }

      const location = selectedVenue || scopedLocation || costCenters.find((c) => c.id === lineItems[0]?.cost_center_id)?.name || "Unknown";
      const supplierId = matchedSupplierId;

      if (!supplierId) {
        toast.error("No supplier selected");
        setSaving(false);
        return;
      }

      // Cross-document-source dedup: block duplicates regardless of force_confirm
      const invoiceNum = extraction.invoice_number || null;
      if (invoiceNum) {
        // Primary dedup: same supplier + invoice number
        const { data: existingDup } = await supabase
          .from("purchases")
          .select("id, document_source")
          .eq("supplier_id", supplierId)
          .eq("invoice_number", invoiceNum)
          .limit(1);
        if (existingDup && existingDup.length > 0) {
          const existingType = existingDup[0].document_source === "supplier_order" ? "web order" : "invoice";
          toast.error("Duplicate document", {
            description: `This document (${invoiceNum}) has already been uploaded as a ${existingType}. The same document cannot be uploaded under a different type.`,
          });
          setSaving(false);
          return;
        }
      } else {
        // Fallback dedup: same supplier + date + total amount (covers force-confirmed with no invoice number)
        const invoiceDate = extraction.invoice_date || new Date().toISOString().split("T")[0];
        const totalAmount = isWeborder ? lineSumExVat : (extraction.total_amount || 0);
        const { data: existingFallback } = await supabase
          .from("purchases")
          .select("id, document_source")
          .eq("supplier_id", supplierId)
          .eq("invoice_date", invoiceDate)
          .eq("total_amount", totalAmount)
          .is("invoice_number", null)
          .limit(1);
        if (existingFallback && existingFallback.length > 0) {
          toast.error("Possible duplicate", {
            description: `A document from this supplier with the same date and total amount already exists. Please verify before uploading again.`,
          });
          setSaving(false);
          return;
        }
      }

      const purchasePayload: any = {
        supplier_id: supplierId,
        location,
        invoice_date: extraction.invoice_date || new Date().toISOString().split("T")[0],
        invoice_number: invoiceNum,
        total_amount: isWeborder ? lineSumExVat : (extraction.total_amount || 0),
        subtotal: isWeborder ? lineSumExVat : (extraction.subtotal || null),
        vat_amount: isWeborder ? null : (extraction.vat_amount || null),
        category: selectedCategory || "Other",
        status: "confirmed",
        notes: extraction.notes || null,
        attachment_url,
        created_by: user?.id,
        extraction_json: extraction,
        extraction_model: extractionMeta?.model || null,
        extraction_version: extractionMeta?.extraction_version || null,
        document_source: documentSource,
        force_confirmed: forceConfirm,
      };

      const { data: newPurchase, error: purchaseError } = await supabase
        .from("purchases").insert(purchasePayload).select().single();

      if (purchaseError) {
        if (purchaseError.message?.includes("idx_purchases_dedup")) throw new Error("Duplicate invoice detected");
        throw purchaseError;
      }

      // Insert line items
      const finalLines = lineItems.filter((li) => li.description.trim());
        const resolvedProducts = new Map<number, any>(); // nonVatLine index → resolved product
        const resolvedNormalized = new Map<number, { qty: number; unit: string; unitCost: number | null; source: string }>(); // nonVatLine index → normalized data
      if (finalLines.length > 0 && newPurchase?.id) {

        // Auto-assign numeric codes to lines missing a product_code
        // Scoped per supplier to keep codes meaningful and avoid global collisions
        // IMPORTANT: Lines with same description get the SAME code to prevent duplicates
        const linesNeedingCodes = finalLines.filter((li) => !li.is_vat && !li.product_code?.trim());
        if (linesNeedingCodes.length > 0 && supplierId) {
          // Get existing numeric codes for THIS supplier
          const { data: existingCodes } = await supabase
            .from("supplier_product_map")
            .select("supplier_product_code")
            .eq("supplier_id", supplierId);
          // Also get globally used numeric codes to avoid any collision
          const { data: globalCodes } = await supabase
            .from("supplier_product_map")
            .select("supplier_product_code");
          const usedNums = new Set<number>();
          (existingCodes || []).forEach((row) => {
            const n = parseInt(row.supplier_product_code, 10);
            if (!isNaN(n)) usedNums.add(n);
          });
          (globalCodes || []).forEach((row) => {
            const n = parseInt(row.supplier_product_code, 10);
            if (!isNaN(n)) usedNums.add(n);
          });
          // Also include codes already on other lines in this invoice
          finalLines.forEach((li) => {
            const n = parseInt(li.product_code || "", 10);
            if (!isNaN(n)) usedNums.add(n);
          });
          // Reserved codes: 0,1,2,3,6,20,40 — start from 4 and skip reserved
          const reservedCodes = [0, 1, 2, 3, 6, 20, 40];
          reservedCodes.forEach((n) => usedNums.add(n));
          let nextCode = 4;
          const descConfirmCodeMap = new Map<string, string>(); // descriptionKey → code
          for (const li of linesNeedingCodes) {
            const dk = descriptionKey(li.description);
            if (descConfirmCodeMap.has(dk)) {
              li.product_code = descConfirmCodeMap.get(dk)!;
              continue;
            }
            while (usedNums.has(nextCode)) nextCode++;
            li.product_code = String(nextCode);
            descConfirmCodeMap.set(dk, String(nextCode));
            usedNums.add(nextCode);
            nextCode++;
          }
          console.log(`Auto-assigned ${linesNeedingCodes.length} supplier codes starting from sequence`);
        }

        // If scoped, make sure all have cost center
        const scopedCcId = scopedLocation ? findCostCenter(costCenters, scopedLocation)?.id : null;

        await supabase.from("purchase_line_items").insert(
          finalLines.map((li) => ({
            purchase_id: newPurchase.id,
            description: li.description,
            quantity: li.quantity,
            unit: li.unit,
            unit_price: li.unit_price,
            discount: li.discount || 0,
            total_price: li.total_price,
            cost_center_id: li.cost_center_id || scopedCcId || null,
            is_vat: li.is_vat || false,
            supplier_product_code: li.product_code || null,
            raw_product_name: li.description,
            gross_weight: li.gross_weight || null,
            net_weight: li.net_weight || null,
            yield_ratio: li.gross_weight && li.net_weight && li.gross_weight > 0
              ? Math.round((li.net_weight / li.gross_weight) * 10000) / 10000
              : null,
          }))
        );

        // Inventory movements for ALL non-VAT lines to the target location
        const targetCcId = scopedCcId || lineItems[0]?.cost_center_id;
        if (targetCcId) {
          const nonVatLines = finalLines.filter((li) => !li.is_vat);
          if (nonVatLines.length > 0) {
            const movements: any[] = [];
            const newMappingsToSave: Array<{ supplier_id: string; supplier_product_code: string; supplier_product_name: string; inventory_product_id: string }> = [];
            // Within-invoice dedup: track resolved products by description (original text for fuzzy matching)
            const invoiceDescProductMap = new Map<string, any>(); // descKey → product (exact match)
            const invoiceDescRawMap = new Map<string, any>(); // raw description → product (fuzzy match)

            for (let lineIdx = 0; lineIdx < nonVatLines.length; lineIdx++) {
              const li = nonVatLines[lineIdx];
              if (li.is_non_inventory) continue; // Skip fee/service lines — no inventory movement
              const supplierUnitCode = li.unit || "pcs";
              const supplierQty = li.quantity || 1;

              // Normalize supplier unit for DB lookup only (conversion uses raw supplier unit first)
              const supplierUnitLower = supplierUnitCode.toLowerCase();
              const mappedUnit = SUPPLIER_UNIT_MAP[supplierUnitLower] || supplierUnitLower;

              // Find the mapped unit record in DB
              let unitRecord = dbUnits.find((u) => u.code.toLowerCase() === mappedUnit);
              if (!unitRecord) unitRecord = (await findUnitByCode(mappedUnit)) || undefined;
              if (!unitRecord) unitRecord = dbUnits.find((u) => u.code === "pcs") || undefined;
              if (!unitRecord) continue;

              // ─── WITHIN-INVOICE DEDUP (HIGHEST PRIORITY AFTER MANUAL) ───
              // If another line with the same description already resolved to a product, reuse it
              let product: any = null;
              const code = li.product_code?.trim() || null;
              const descKey = descriptionKey(li.description);
              const lookupKeys = getLineLookupKeys(li);

              // Check within-invoice dedup first: exact descKey match, then fuzzy word overlap
              if (!li.manual_product_id) {
                let dedupProduct = invoiceDescProductMap.get(descKey);
                // Fuzzy fallback: search all resolved descriptions for ≥80% word overlap
                if (!dedupProduct) {
                  dedupProduct = fuzzyMapLookup(li.description, invoiceDescRawMap);
                }
                if (dedupProduct) {
                  product = dedupProduct;
                  // Save both code and description-key mappings for robustness
                  if (matchedSupplierId && lookupKeys.length > 0) {
                    lookupKeys.forEach((mapKey) => {
                      newMappingsToSave.push({
                        supplier_id: matchedSupplierId,
                        supplier_product_code: mapKey,
                        supplier_product_name: li.description,
                        inventory_product_id: product.id,
                      });
                    });
                  }
                }
              }

              // ─── MANUAL PRODUCT OVERRIDE (HIGHEST PRIORITY) ───
              if (!product && li.manual_product_id) {
                // User explicitly assigned a product — use it directly
                const { data: manualProduct } = await supabase
                  .from("products")
                  .select("*")
                  .eq("id", li.manual_product_id)
                  .single();
                if (manualProduct) {
                  product = manualProduct;
                  // Save both code and description-key mappings for future invoices
                  if (matchedSupplierId && lookupKeys.length > 0) {
                    lookupKeys.forEach((mapKey) => {
                      newMappingsToSave.push({
                        supplier_id: matchedSupplierId,
                        supplier_product_code: mapKey,
                        supplier_product_name: li.description,
                        inventory_product_id: product.id,
                      });
                    });
                  }
                }
              }

              // ─── SUPPLIER CODE/DESCRIPTION MAPPING (SECONDARY) ───
              if (!product && matchedSupplierId && lookupKeys.length > 0) {
                const mapping = lookupKeys
                  .map((k) => supplierCodeMap.get(k))
                  .find((m): m is { inventory_product_id: string; mapping_id: string } => Boolean(m));
                if (!mapping) {
                  // continue to fallback
                } else {
                const { data: mappedProduct } = await supabase
                  .from("products")
                  .select("*")
                  .eq("id", mapping.inventory_product_id)
                  .single();
                if (mappedProduct) {
                  const hasStrongCode = Boolean(code) && !isEffectivelyCodeless(code);
                  const mappedLabel = mappedProduct.display_name || mappedProduct.name;
                  if (isMappingConsistent(li.description, mappedLabel, hasStrongCode)) {
                    product = mappedProduct;
                    // Increment match count
                    await supabase
                      .from("supplier_product_map")
                      .update({ match_count: ((mappedProduct as any).match_count || 1) + 1, updated_at: new Date().toISOString() } as any)
                      .eq("id", mapping.mapping_id);
                  }
                }
                }
              }

              // ─── FALLBACK: text-based matching ───
              if (!product) {
                product = await findOrCreateProduct(li.description, unitRecord.id, {
                  supplierCode: code || undefined,
                  baseUnit: supplierUnitCode,
                  supplierId: matchedSupplierId || undefined,
                  producer: li.producer || undefined,
                });
                // Auto-save mapping for future invoices (code-based or description-based)
                if (product && matchedSupplierId) {
                  const mappingKeys = lookupKeys.length > 0 ? lookupKeys : [descKey];
                  mappingKeys.forEach((mapKey) => {
                    newMappingsToSave.push({
                      supplier_id: matchedSupplierId,
                      supplier_product_code: mapKey,
                      supplier_product_name: li.description,
                      inventory_product_id: product.id,
                    });
                  });
                }
              }

              // Track resolved product for reuse in alias saving & line linking
              if (product) {
                resolvedProducts.set(lineIdx, product);
                // Store in both exact and fuzzy dedup maps
                if (!invoiceDescProductMap.has(descKey)) {
                  invoiceDescProductMap.set(descKey, product);
                }
                if (!invoiceDescRawMap.has(li.description)) {
                  invoiceDescRawMap.set(li.description, product);
                }
              }

              // Apply multi-level pack conversion.
              // IMPORTANT: use raw supplier unit first (e.g. BK, KRT), then fallback to mapped unit (e.g. tray, carton).
              let inventoryQty = supplierQty;
              let inventoryUnitCode = mappedUnit;
              const productConversions = (activePackConversions || []).filter(
                (c: any) => c.product_id === product.id
              );
              if (productConversions.length > 0) {
                const resolvedFromSupplier = resolveToBaseUnit(supplierUnitCode, supplierQty, productConversions, matchedSupplierId);
                if (resolvedFromSupplier.unit !== supplierUnitCode.toLowerCase() || supplierUnitCode.toLowerCase() === mappedUnit) {
                  inventoryQty = resolvedFromSupplier.qty;
                  inventoryUnitCode = resolvedFromSupplier.unit;
                } else {
                  const resolvedFromMapped = resolveToBaseUnit(mappedUnit, supplierQty, productConversions, matchedSupplierId);
                  inventoryQty = resolvedFromMapped.qty;
                  inventoryUnitCode = resolvedFromMapped.unit;
                }
              }

              // Find the inventory unit record
              let invUnitRecord = dbUnits.find((u) => u.code.toLowerCase() === inventoryUnitCode);
              if (!invUnitRecord) invUnitRecord = (await findUnitByCode(inventoryUnitCode)) || undefined;
              if (!invUnitRecord) invUnitRecord = unitRecord;

              // Calculate unit cost in inventory units
              const totalPrice = li.total_price || (supplierQty * (li.unit_price || 0));
              const inventoryUnitCost = inventoryQty > 0 ? totalPrice / inventoryQty : null;

              const lineCcId = li.cost_center_id || targetCcId;
              // Use the document's invoice/delivery date so movements are grouped by actual date
              const movementDate = extraction.invoice_date
                ? new Date(extraction.invoice_date + "T12:00:00Z").toISOString()
                : new Date().toISOString();

              // Determine conversion source
              const convSource = li.net_weight ? "invoice_weight" :
                productConversions.length > 0 ? "pack_conversion" :
                li.manual_product_id ? "manual" : "auto";

              // Track normalized data for persisting to purchase_line_items
              resolvedNormalized.set(lineIdx, {
                qty: inventoryQty,
                unit: inventoryUnitCode,
                unitCost: inventoryUnitCost,
                source: convSource,
              });

              // If net weight is available, use it for stock posting (seafood logic)
              const stockQty = li.net_weight && li.net_weight > 0 ? li.net_weight : inventoryQty;
              const stockUnitCost = stockQty > 0 ? totalPrice / stockQty : inventoryUnitCost;

              movements.push({
                location_id: lineCcId,
                product_id: product.id,
                qty: stockQty,
                unit_id: invUnitRecord.id,
                unit_cost: stockUnitCost,
                movement_type: "purchase" as const,
                reference_type: "purchase",
                reference_id: newPurchase.id,
                created_by: user?.id,
                created_at: movementDate,
                supplier_qty: supplierQty,
                supplier_unit: supplierUnitCode,
              });
            }
            if (movements.length > 0) {
              await supabase.from("inventory_movements").insert(movements);
            }
            // Note: inventory_balances are updated automatically by the update_inventory_balance trigger

            // Save new supplier code mappings for future auto-matching
            if (newMappingsToSave.length > 0) {
              try {
                await supabase.from("supplier_product_map").upsert(
                  newMappingsToSave,
                  { onConflict: "supplier_id,supplier_product_code" }
                );
                console.log(`Saved ${newMappingsToSave.length} new supplier code mappings`);
              } catch (mapErr) {
                console.warn("Failed to save supplier code mappings:", mapErr);
              }
            }

            // Link line items back to their products and persist normalized data
            for (let lineIdx = 0; lineIdx < nonVatLines.length; lineIdx++) {
              const li = nonVatLines[lineIdx];
              const product = resolvedProducts.get(lineIdx);
              if (product) {
                const norm = resolvedNormalized.get(lineIdx);
                // Compute final normalized cost using net weight if available
                const netCostQty = li.net_weight && li.net_weight > 0 ? li.net_weight : (norm?.qty || 0);
                const lineTotal = li.total_price || ((li.quantity || 0) * (li.unit_price || 0));
                const finalNormCost = netCostQty > 0 ? Math.round((lineTotal / netCostQty) * 100) / 100 : null;

                await supabase
                  .from("purchase_line_items")
                  .update({
                    final_product_id: product.id,
                    detected_product_id: product.id,
                    review_status: "auto_matched",
                    normalized_qty: netCostQty > 0 ? Math.round(netCostQty * 10000) / 10000 : null,
                    normalized_unit: norm?.unit || null,
                    normalized_unit_cost: finalNormCost,
                    conversion_source: norm?.source || null,
                  })
                  .eq("purchase_id", newPurchase.id)
                  .eq("description", li.description);

                // Persist storage_type to product master if set on line
                if (li.storage_type) {
                  await supabase
                    .from("products")
                    .update({ storage_type: li.storage_type })
                    .eq("id", product.id);
                }

                // Update product default_yield if net/gross weight provided
                if (li.gross_weight && li.net_weight && li.gross_weight > 0) {
                  const yieldRatio = Math.round((li.net_weight / li.gross_weight) * 10000) / 10000;
                  await supabase
                    .from("products")
                    .update({ default_yield: yieldRatio, yield_type: "frozen_thawed" })
                    .eq("id", product.id)
                    .is("default_yield", null); // Only set if not already defined
                }
              }
            }

            // ─── AUTO-POPULATE location_products ───
            // Link products from confirmed purchase_line_items to invoice location
            const { data: linkedLines } = await supabase
              .from("purchase_line_items")
              .select("final_product_id")
              .eq("purchase_id", newPurchase.id)
              .not("final_product_id", "is", null);

            const allLineProductIds = [...new Set(
              (linkedLines || []).map((li: any) => li.final_product_id as string)
            )];

            if (allLineProductIds.length > 0) {
              const { data: locRow } = await supabase
                .from("locations")
                .select("id")
                .eq("name", location)
                .maybeSingle();

              if (locRow) {
                const lpInserts = allLineProductIds.map((pid) => ({
                  location_id: locRow.id,
                  product_id: pid,
                }));

                await supabase
                  .from("location_products")
                  .upsert(lpInserts, { onConflict: "location_id,product_id" })
                  .then(({ error }) => {
                    if (error) console.warn("location_products upsert error:", error);
                    else console.log(`Linked ${lpInserts.length} products to ${location}`);
                  });
              }
            }
          }
        }
      }

      // Auto-learn product aliases from confirmed line item descriptions
      // Reuse resolvedProducts map from movements loop to avoid redundant findOrCreateProduct calls
      try {
        const aliasInserts: Array<{ alias_name: string; product_id: string; alias_type: string; is_verified: boolean; supplier_id?: string }> = [];
        const confirmedNonVat = lineItems.filter((li) => li.description.trim() && !li.is_vat);
        
        // Build a description→product map from resolvedProducts (indexed by nonVatLine index)
        const descToProduct = new Map<string, any>();
        const nonVatForAlias = finalLines?.filter((li: any) => !li.is_vat) || [];
        for (let i = 0; i < nonVatForAlias.length; i++) {
          const p = resolvedProducts?.get(i);
          if (p) descToProduct.set(nonVatForAlias[i].description, p);
        }

        for (const li of confirmedNonVat) {
          const product = descToProduct.get(li.description);
          if (product) {
            const rawName = li.description.trim();
            // Check if alias already exists
            const { data: existingAlias } = await supabase
              .from("product_aliases")
              .select("id")
              .eq("product_id", product.id)
              .ilike("alias_name", rawName)
              .limit(1)
              .maybeSingle();
            if (!existingAlias && rawName.toLowerCase() !== product.name.toLowerCase()) {
              aliasInserts.push({
                alias_name: rawName,
                product_id: product.id,
                alias_type: "invoice",
                is_verified: true,
                ...(matchedSupplierId ? { supplier_id: matchedSupplierId } : {}),
              });
            }
          }
        }
        if (aliasInserts.length > 0) {
          await supabase.from("product_aliases").insert(aliasInserts);
        }
      } catch (aliasErr) {
        console.warn("Failed to auto-learn aliases:", aliasErr);
      }

      // ─── AUTO-LEARN PRICE HISTORY ───
      try {
        const priceLines: Array<{
          product_id: string;
          supplier_product_code?: string | null;
          unit?: string | null;
          quantity?: number | null;
          unit_price: number;
          total_price?: number | null;
          normalized_unit_cost?: number | null;
          normalized_qty?: number | null;
          normalized_unit?: string | null;
        }> = [];
        const nonVatForPrices = finalLines?.filter((li: any) => !li.is_vat) || [];
        for (let i = 0; i < nonVatForPrices.length; i++) {
          const li = nonVatForPrices[i];
          const product = resolvedProducts?.get(i);
          if (product && li.unit_price && li.unit_price > 0) {
            const norm = resolvedNormalized?.get(i);
            const netCostQty = li.net_weight && li.net_weight > 0 ? li.net_weight : (norm?.qty || 0);
            const lineTotal = li.total_price || ((li.quantity || 0) * (li.unit_price || 0));
            const normUnitCost = netCostQty > 0 ? Math.round((lineTotal / netCostQty) * 100) / 100 : null;
            priceLines.push({
              product_id: product.id,
              supplier_product_code: li.product_code || null,
              unit: li.unit || null,
              quantity: li.quantity || null,
              unit_price: li.unit_price,
              total_price: li.total_price || null,
              normalized_unit_cost: normUnitCost,
              normalized_qty: netCostQty > 0 ? Math.round(netCostQty * 10000) / 10000 : null,
              normalized_unit: norm?.unit || null,
            });
          }
        }
        if (priceLines.length > 0 && supplierId && newPurchase?.id) {
          const { savePriceHistory } = await import("@/hooks/useSupplierPriceHistory");
          await savePriceHistory(
            supplierId,
            newPurchase.id,
            extraction.invoice_date || new Date().toISOString().split("T")[0],
            priceLines
          );
        }
      } catch (priceErr) {
        console.warn("Failed to save price history:", priceErr);
      }
      setReviewStatus("confirmed");
      sessionStorage.removeItem("invoiceReviewData");
      toast.success("Invoice saved successfully!");

      setTimeout(() => {
        navigate("/purchases" + (scopedLocation ? `?location=${encodeURIComponent(scopedLocation)}` : ""));
      }, 1500);
    } catch (err: any) {
      console.error("Save error:", err);
      toast.error(`Failed to save: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  if (!extraction) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const supplierDisplay = matchedSupplierId
    ? suppliers.find((s) => s.id === matchedSupplierId)?.name
    : extraction.supplier_name;

  return (
    <div className="min-h-screen bg-background">
      <div className="fixed inset-0 bg-gradient-to-br from-primary/5 via-background to-background pointer-events-none" />

      {/* Top bar */}
      <div className="relative border-b bg-card/80 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-screen-2xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" onClick={() => navigate("/purchases" + (scopedLocation ? `?location=${encodeURIComponent(scopedLocation)}` : ""))}>
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <div>
              <h1 className="text-base font-bold tracking-tight">{isWeborder ? "Web Order Review" : "Invoice Review"}</h1>
              <p className="text-xs text-muted-foreground">{isWeborder ? "Verify order extraction before posting to inventory" : "Verify OCR extraction before posting"}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Badge className={`${statusColors[reviewStatus]} border text-xs`}>
              {statusLabels[reviewStatus]}
            </Badge>
            {!isEditing ? (
              <Button variant="outline" size="sm" className="gap-1.5 text-xs" onClick={() => setIsEditing(true)}>
                <Unlock className="h-3.5 w-3.5" /> Enable Edit
              </Button>
            ) : (
              <Button size="sm" className="gap-1.5 text-xs" onClick={() => setIsEditing(false)}>
                <Lock className="h-3.5 w-3.5" /> Done Editing
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Main content */}
      <div className="relative max-w-screen-2xl mx-auto px-4 py-6">
        <div className="space-y-6">
          {/* Top: Original invoice preview */}
          {showOriginal && previewUrl && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5" /> Original Invoice
                </p>
                <Button variant="ghost" size="sm" className="text-xs gap-1 h-7" onClick={() => setShowOriginal(false)}>
                  <PanelLeftClose className="h-3.5 w-3.5" /> Hide
                </Button>
              </div>
              <div className="rounded-lg border bg-muted/30 overflow-hidden">
                {isPdf ? (
                  <PdfCanvasViewer url={previewUrl} className="w-full h-[500px] lg:h-[600px] rounded" />
                ) : (
                  <div className="overflow-auto h-[500px] lg:h-[600px] flex items-start justify-center p-2">
                    <img src={previewUrl} alt="Original invoice" className="max-w-full rounded object-contain" />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Below: Extracted data */}
          <div className="max-w-5xl mx-auto space-y-5">
            {/* Show/hide invoice toggle */}
            {!showOriginal && previewUrl && (
              <Button variant="outline" size="sm" className="text-xs gap-1" onClick={() => setShowOriginal(true)}>
                <PanelLeft className="h-3.5 w-3.5" /> Show Invoice
              </Button>
            )}

            {/* Validation Dashboard */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {headerConfidence !== null && (
                <Card className="border">
                  <CardContent className="p-3 text-center">
                    <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Header</p>
                    <p className={`text-lg font-bold ${headerConfidence >= 90 ? "text-green-600 dark:text-green-400" : headerConfidence >= 70 ? "text-yellow-600 dark:text-yellow-400" : "text-destructive"}`}>
                      {headerConfidence}%
                    </p>
                  </CardContent>
                </Card>
              )}
              {lineConfidence !== null && (
                <Card className="border">
                  <CardContent className="p-3 text-center">
                    <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Lines</p>
                    <p className={`text-lg font-bold ${lineConfidence >= 90 ? "text-green-600 dark:text-green-400" : lineConfidence >= 70 ? "text-yellow-600 dark:text-yellow-400" : "text-destructive"}`}>
                      {lineConfidence}%
                    </p>
                  </CardContent>
                </Card>
              )}
              <Card className="border">
                <CardContent className="p-3 text-center">
                  <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Line ↔ Subtotal</p>
                  {isLineSumBalanced ? (
                    <p className="text-lg font-bold text-green-600 dark:text-green-400">✓ Match</p>
                  ) : (
                    <p className="text-lg font-bold text-destructive">{subtotalVsLines?.toFixed(2) ?? "?"}</p>
                  )}
                </CardContent>
              </Card>
              {!isWeborder && (
                <Card className="border">
                  <CardContent className="p-3 text-center">
                    <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Sub+VAT=Total</p>
                    {isTotalConsistent ? (
                      <p className="text-lg font-bold text-green-600 dark:text-green-400">✓ Match</p>
                    ) : (
                      <p className="text-lg font-bold text-destructive">{totalConsistency?.toFixed(2) ?? "?"}</p>
                    )}
                  </CardContent>
                </Card>
              )}
              <Card className="border">
                <CardContent className="p-3 text-center">
                  <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Suspicious</p>
                  <p className={`text-lg font-bold ${suspiciousCount === 0 ? "text-green-600 dark:text-green-400" : "text-destructive"}`}>
                    {suspiciousCount}
                  </p>
                </CardContent>
              </Card>
              <Card className="border">
                <CardContent className="p-3 text-center">
                  <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Totals</p>
                  {isWeborder ? (
                    lineSumExVat > 0 ? (
                      <p className="text-lg font-bold text-green-600 dark:text-green-400">✓ Order</p>
                    ) : (
                      <p className="text-lg font-bold text-destructive">No lines</p>
                    )
                  ) : extractedSubtotal != null && extractedVat != null && extractedTotal != null ? (
                    <p className="text-lg font-bold text-green-600 dark:text-green-400">✓ All</p>
                  ) : (
                    <p className="text-lg font-bold text-destructive">Missing</p>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Unmapped supplier codes warning */}
            {codeMapLoaded && unmappedCodes.length > 0 && (
              <div className="rounded-lg border border-yellow-500/50 bg-yellow-500/5 p-4 space-y-3">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="h-5 w-5 text-yellow-600 mt-0.5 shrink-0" />
                  <div className="space-y-2 flex-1">
                    <p className="text-sm font-semibold text-yellow-700 dark:text-yellow-400">
                      {unmappedCodes.length} unmapped supplier product code{unmappedCodes.length > 1 ? "s" : ""}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      These codes haven't been mapped to inventory products yet. On confirm, the system will auto-map them based on text matching. 
                      Future invoices with these codes will auto-resolve instantly.
                    </p>
                    <div className="space-y-1.5">
                      {unmappedCodes.map((uc) => {
                        const existingMapping = supplierCodeMap.get(uc.code);
                        return (
                          <div key={`${uc.code}-${uc.lineIndex}`} className="flex items-center gap-2 text-xs bg-background/80 rounded-md p-2 border">
                            <Badge variant="outline" className="font-mono text-[10px]">Code: {uc.code}</Badge>
                            <span className="text-muted-foreground truncate">{uc.description.slice(0, 50)}</span>
                            {existingMapping ? (
                              <Badge className="bg-green-500/10 text-green-700 dark:text-green-400 border-green-500/30 text-[10px]">✓ Mapped</Badge>
                            ) : (
                              <Badge variant="secondary" className="text-[10px]">Will auto-map on confirm</Badge>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Supplier code mapping status */}
            {codeMapLoaded && supplierCodeMap.size > 0 && unmappedCodes.length === 0 && (
              <div className="rounded-lg border border-green-500/30 bg-green-500/5 p-3">
                <div className="flex items-center gap-2 text-sm">
                  <CheckCircle className="h-4 w-4 text-green-600 dark:text-green-400" />
                  <span className="font-medium text-green-700 dark:text-green-400">
                    All {supplierCodeMap.size} supplier codes mapped to inventory products
                  </span>
                </div>
              </div>
            )}

            {/* Merge suggestions */}
            {mergeSuggestions.length > 0 && (
              <div className="rounded-lg border border-primary/50 bg-primary/5 p-4 space-y-3">
                <div className="flex items-start gap-3">
                  <Lightbulb className="h-5 w-5 text-primary mt-0.5 shrink-0" />
                  <div className="space-y-1 flex-1">
                    <p className="text-sm font-semibold">
                      {mergeSuggestions.length} merge suggestion{mergeSuggestions.length > 1 ? "s" : ""} — same product on multiple lines
                    </p>
                    <div className="space-y-2">
                      {mergeSuggestions.map((sg, sgIdx) => (
                        <div key={sgIdx} className="flex items-center gap-2 text-sm bg-background/80 rounded-md p-2 border">
                          <div className="flex-1 space-y-0.5">
                            <p className="text-xs text-muted-foreground">{sg.reason}</p>
                            <p className="font-mono text-xs">
                              Lines: {sg.indices.map((i) => `#${i + 1} "${lineItems[i]?.description?.slice(0, 40)}…"`).join(" + ")}
                            </p>
                            <p className="text-xs">
                              Total: {sg.indices.reduce((s, i) => s + (lineItems[i]?.quantity || 0), 0)} {lineItems[sg.indices[0]]?.unit || "pcs"} = {sg.indices.reduce((s, i) => s + (lineItems[i]?.total_price || 0), 0).toFixed(2)} DKK
                            </p>
                          </div>
                          <div className="flex gap-1">
                            <Button
                              size="sm"
                              variant="default"
                              onClick={() => {
                                setLineItems((prev) => {
                                  const result = mergeLines(prev, sg.indices);
                                  setOriginalLineItems(JSON.parse(JSON.stringify(result)));
                                  return result;
                                });
                                setMergeSuggestions((prev) => prev.filter((_, i) => i !== sgIdx));
                                toast.success("Lines merged");
                              }}
                            >
                              Merge
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setMergeSuggestions((prev) => prev.filter((_, i) => i !== sgIdx))}
                            >
                              Skip
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Product match suggestions for codeless lines */}
            {productMatchSuggestions.length > 0 && (
              <div className="rounded-lg border border-blue-500/50 bg-blue-500/5 p-4 space-y-3">
                <div className="flex items-start gap-3">
                  <Lightbulb className="h-5 w-5 text-blue-600 dark:text-blue-400 mt-0.5 shrink-0" />
                  <div className="space-y-1 flex-1">
                    <p className="text-sm font-semibold text-blue-700 dark:text-blue-400">
                      {productMatchSuggestions.length} product match suggestion{productMatchSuggestions.length > 1 ? "s" : ""} — similar products found in inventory
                    </p>
                    <p className="text-xs text-muted-foreground">
                      These invoice lines have no product code but have a 99%+ name match with existing products. Confirm to use the matched product's code.
                    </p>
                    <div className="space-y-2">
                      {productMatchSuggestions.map((sg, sgIdx) => (
                        <div key={sgIdx} className="flex items-center gap-2 text-sm bg-background/80 rounded-md p-2 border">
                          <div className="flex-1 space-y-0.5">
                            <p className="font-mono text-xs">
                              Line #{sg.lineIndex + 1}: <span className="font-semibold">"{sg.lineDescription}"</span>
                            </p>
                            <p className="text-xs">
                              → Matches <span className="font-semibold text-blue-700 dark:text-blue-400">"{sg.matchedProduct.display_name || sg.matchedProduct.name}"</span>
                              {sg.matchedProduct.supplier_code && (
                                <span className="ml-1 text-muted-foreground">(code: {sg.matchedProduct.supplier_code})</span>
                              )}
                              <Badge variant="outline" className="ml-2 text-[10px]">{sg.similarity}% match</Badge>
                            </p>
                          </div>
                          <div className="flex gap-1">
                            <Button
                              size="sm"
                              variant="default"
                              onClick={async () => {
                                // Accept: set manual_product_id and use the product's existing supplier code
                                const productCode = sg.matchedProduct.supplier_code;
                                setLineItems((prev) => prev.map((li, idx) => {
                                  if (idx !== sg.lineIndex) return li;
                                  return {
                                    ...li,
                                    manual_product_id: sg.matchedProduct.id,
                                    ...(productCode ? { product_code: productCode } : {}),
                                  };
                                }));
                                setProductMatchSuggestions((prev) => prev.filter((_, i) => i !== sgIdx));

                                // If no supplier_code on the product, assign a new unique code
                                if (!productCode) {
                                  const { data: globalCodes } = await supabase
                                    .from("supplier_product_map")
                                    .select("supplier_product_code");
                                  const usedNums = new Set<number>([0, 1, 2, 3, 6, 20, 40]);
                                  (globalCodes || []).forEach((row) => {
                                    const n = parseInt(row.supplier_product_code, 10);
                                    if (!isNaN(n)) usedNums.add(n);
                                  });
                                  lineItems.forEach((li) => {
                                    const n = parseInt(li.product_code || "", 10);
                                    if (!isNaN(n)) usedNums.add(n);
                                  });
                                  let nextCode = 4;
                                  while (usedNums.has(nextCode)) nextCode++;
                                  setLineItems((prev) => prev.map((li, idx) =>
                                    idx === sg.lineIndex ? { ...li, product_code: String(nextCode) } : li
                                  ));
                                }

                                toast.success(`Matched "${sg.lineDescription}" → "${sg.matchedProduct.display_name || sg.matchedProduct.name}"`);
                              }}
                            >
                              ✓ Confirm Match
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={async () => {
                                // Reject: assign a new unique code instead
                                setProductMatchSuggestions((prev) => prev.filter((_, i) => i !== sgIdx));
                                const { data: globalCodes } = await supabase
                                  .from("supplier_product_map")
                                  .select("supplier_product_code");
                                const usedNums = new Set<number>([0, 1, 2, 3, 6, 20, 40]);
                                (globalCodes || []).forEach((row) => {
                                  const n = parseInt(row.supplier_product_code, 10);
                                  if (!isNaN(n)) usedNums.add(n);
                                });
                                lineItems.forEach((li) => {
                                  const n = parseInt(li.product_code || "", 10);
                                  if (!isNaN(n)) usedNums.add(n);
                                });
                                let nextCode = 4;
                                while (usedNums.has(nextCode)) nextCode++;
                                setLineItems((prev) => prev.map((li, idx) =>
                                  idx === sg.lineIndex ? { ...li, product_code: String(nextCode) } : li
                                ));
                                toast.info("Match skipped — new code assigned");
                              }}
                            >
                              Skip
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Mismatch alerts */}
            {!isLineSumBalanced && (
              <div className="rounded-lg border border-destructive/50 bg-destructive/5 p-4">
                <div className="flex items-start gap-3">
                  <XCircle className="h-5 w-5 text-destructive mt-0.5 shrink-0" />
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-destructive">Line items sum does not match subtotal</p>
                    <div className="grid grid-cols-3 gap-4 text-sm">
                      <div>
                        <p className="text-xs text-muted-foreground">Extracted Subtotal</p>
                        <p className="font-mono font-semibold">{extractedSubtotal?.toFixed(2) ?? "—"} DKK</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Line Items Sum</p>
                        <p className="font-mono font-semibold">{lineSumExVat.toFixed(2)} DKK</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Difference</p>
                        <p className="font-mono font-bold text-destructive">
                          {subtotalVsLines != null ? `${subtotalVsLines > 0 ? "+" : ""}${subtotalVsLines.toFixed(2)}` : "?"} DKK
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {!isWeborder && !isTotalConsistent && (
              <div className="rounded-lg border border-destructive/50 bg-destructive/5 p-4">
                <div className="flex items-start gap-3">
                  <ShieldAlert className="h-5 w-5 text-destructive mt-0.5 shrink-0" />
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-destructive">Subtotal + VAT ≠ Total incl. VAT</p>
                    <div className="grid grid-cols-3 gap-4 text-sm">
                      <div>
                        <p className="text-xs text-muted-foreground">Subtotal + VAT</p>
                        <p className="font-mono font-semibold">{subtotalPlusVat?.toFixed(2) ?? "—"} DKK</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Total incl. VAT</p>
                        <p className="font-mono font-semibold">{extractedTotal?.toFixed(2) ?? "—"} DKK</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Difference</p>
                        <p className="font-mono font-bold text-destructive">{totalConsistency?.toFixed(2) ?? "?"} DKK</p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {!isWeborder && (extractedSubtotal == null || extractedVat == null || extractedTotal == null) && (
              <div className="rounded-lg border border-yellow-500/50 bg-yellow-500/5 p-4">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="h-5 w-5 text-yellow-600 mt-0.5 shrink-0" />
                  <div className="flex-1">
                    <p className="text-sm font-semibold text-yellow-700 dark:text-yellow-400">Missing totals</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      {extractedSubtotal == null && "Subtotal (ex-VAT) not extracted. "}
                      {extractedVat == null && "VAT amount not extracted. "}
                      {extractedTotal == null && "Total incl. VAT not extracted. "}
                      These are required before the invoice can be confirmed.
                    </p>
                    <Button
                      variant="outline"
                      size="sm"
                      className="mt-3 text-xs"
                      onClick={() => {
                        const subtotal = lineSumExVat;
                        const vat = Math.round(subtotal * 0.25 * 100) / 100;
                        const total = Math.round((subtotal + vat) * 100) / 100;
                        setExtraction((prev) => prev ? { ...prev, subtotal, vat_amount: vat, total_amount: total } : prev);
                        toast.success(`Totals calculated: Subtotal ${subtotal.toFixed(2)}, VAT ${vat.toFixed(2)}, Total ${total.toFixed(2)} DKK`);
                      }}
                    >
                      <Lightbulb className="h-3.5 w-3.5 mr-1.5" />
                      Calculate from lines (25% VAT)
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {/* Server-side validation alerts */}
            {globalServerFlags.length > 0 && (
              <div className="space-y-2">
                {globalServerFlags.map((flag, i) => (
                  <div key={i} className={`rounded-lg border p-4 ${flag.type === "error" ? "border-destructive/50 bg-destructive/5" : "border-yellow-500/50 bg-yellow-500/5"}`}>
                    <div className="flex items-start gap-3">
                      {flag.type === "error" ? (
                        <ShieldAlert className="h-5 w-5 text-destructive mt-0.5 shrink-0" />
                      ) : (
                        <AlertTriangle className="h-5 w-5 text-yellow-600 mt-0.5 shrink-0" />
                      )}
                      <div>
                        <p className={`text-sm font-semibold ${flag.type === "error" ? "text-destructive" : "text-yellow-700 dark:text-yellow-400"}`}>
                          Server Validation
                        </p>
                        <p className="text-xs text-muted-foreground mt-1">{flag.message}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Invoice Details</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
                  <div>
                    <p className="text-xs text-muted-foreground mb-1">Supplier</p>
                    {isEditing ? (
                      <Popover>
                        <PopoverTrigger asChild>
                          <Button variant="outline" size="sm" className="h-8 w-full justify-start text-xs font-normal">
                            {matchedSupplierId
                              ? suppliers.find((s) => s.id === matchedSupplierId)?.name || "Select supplier"
                              : pendingSupplier?.name || "Select supplier"}
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-[220px] p-0" align="start">
                          <Command>
                            <CommandInput placeholder="Search or create..." value={supplierSearch} onValueChange={setSupplierSearch} className="text-xs" />
                            <CommandList>
                              <CommandEmpty className="p-2">
                                {supplierSearch.trim() && (
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="w-full justify-start text-xs gap-1.5"
                                    disabled={creatingSupplier}
                                    onClick={async () => {
                                      const name = supplierSearch.trim();
                                      if (!name) return;
                                      setCreatingSupplier(true);
                                      try {
                                        const newS = await createSupplier.mutateAsync({ name });
                                        setMatchedSupplierId(newS.id);
                                        setPendingSupplier(null);
                                        setExtraction((prev) => prev ? { ...prev, supplier_name: name } : prev);
                                        setSupplierSearch("");
                                        toast.success(`Supplier "${name}" created`);
                                      } catch {
                                        toast.error("Failed to create supplier");
                                      } finally {
                                        setCreatingSupplier(false);
                                      }
                                    }}
                                  >
                                    <Plus className="h-3.5 w-3.5" />
                                    {creatingSupplier ? "Creating..." : `Create "${supplierSearch.trim()}"`}
                                  </Button>
                                )}
                              </CommandEmpty>
                              <CommandGroup>
                                {suppliers.map((s) => (
                                  <CommandItem
                                    key={s.id}
                                    value={s.name}
                                    onSelect={() => {
                                      setMatchedSupplierId(s.id);
                                      setPendingSupplier(null);
                                      setExtraction((prev) => prev ? { ...prev, supplier_name: s.name } : prev);
                                      setSupplierSearch("");
                                    }}
                                    className="text-xs"
                                  >
                                    {s.name}
                                    {matchedSupplierId === s.id && <CheckCircle className="ml-auto h-3.5 w-3.5 text-primary" />}
                                  </CommandItem>
                                ))}
                              </CommandGroup>
                            </CommandList>
                          </Command>
                        </PopoverContent>
                      </Popover>
                    ) : (
                      <>
                        <p className="font-medium flex items-center gap-1.5">
                          {!!pendingSupplier && <AlertTriangle className="h-3.5 w-3.5 text-yellow-500" />}
                          {supplierDisplay || "Unknown"}
                          {!!pendingSupplier && <Badge variant="outline" className="text-[10px] ml-1">New</Badge>}
                        </p>
                        {extraction.supplier_cvr && (
                          <p className="text-xs text-muted-foreground">CVR: {extraction.supplier_cvr}</p>
                        )}
                      </>
                    )}
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground mb-1">Invoice #</p>
                    <p className="font-medium font-mono">{extraction.invoice_number || "—"}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground mb-1">Invoice Date</p>
                    {isEditing ? (
                      <Input
                        type="date"
                        value={extraction.invoice_date || ""}
                        onChange={(e) => setExtraction((prev) => prev ? { ...prev, invoice_date: e.target.value } : prev)}
                        className="h-8 text-xs w-full"
                      />
                    ) : (
                      <p className="font-medium">{extraction.invoice_date || "—"}</p>
                    )}
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground mb-1">Category</p>
                    {isEditing ? (
                      <Popover>
                        <PopoverTrigger asChild>
                          <Button variant="outline" size="sm" className="h-8 w-full justify-start text-xs font-normal">
                            {selectedCategory || "Select category"}
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-[200px] p-0" align="start">
                          <Command>
                            <CommandInput placeholder="Search or create..." value={categorySearch} onValueChange={setCategorySearch} className="text-xs" />
                            <CommandList>
                              <CommandEmpty className="p-2">
                                {categorySearch.trim() && (
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="w-full justify-start text-xs gap-1.5"
                                    onClick={() => {
                                      const name = categorySearch.trim();
                                      setCustomCategories((prev) => prev.includes(name) ? prev : [...prev, name]);
                                      setSelectedCategory(name);
                                      setCategorySearch("");
                                      toast.success(`Category "${name}" added`);
                                    }}
                                  >
                                    <Plus className="h-3.5 w-3.5" />
                                    Create "{categorySearch.trim()}"
                                  </Button>
                                )}
                              </CommandEmpty>
                              <CommandGroup>
                                {[...["Fish", "Buns", "Packaging", "Oil", "Cleaning", "Beverages", "Condiments", "Produce", "Equipment", "Other"], ...customCategories]
                                  .filter((c, i, arr) => arr.indexOf(c) === i)
                                  .map((c) => (
                                    <CommandItem
                                      key={c}
                                      value={c}
                                      onSelect={() => {
                                        setSelectedCategory(c);
                                        setCategorySearch("");
                                      }}
                                      className="text-xs"
                                    >
                                      {c}
                                      {selectedCategory === c && <CheckCircle className="ml-auto h-3.5 w-3.5 text-primary" />}
                                    </CommandItem>
                                  ))}
                              </CommandGroup>
                            </CommandList>
                          </Command>
                        </PopoverContent>
                      </Popover>
                    ) : (
                      <p className="font-medium">{selectedCategory || "—"}</p>
                    )}
                  </div>
                </div>

                {/* Totals row */}
                <div className={`grid ${isWeborder ? "grid-cols-1" : "grid-cols-3"} gap-4 mt-4 pt-4 border-t`}>
                  {!isWeborder && (
                    <div>
                      <p className="text-xs text-muted-foreground mb-1">Subtotal (ex. moms)</p>
                      <p className={`font-bold font-mono text-base ${extractedSubtotal == null ? "text-destructive" : ""}`}>
                        {extractedSubtotal?.toFixed(2) ?? "NOT EXTRACTED"} {extractedSubtotal != null && "DKK"}
                      </p>
                    </div>
                  )}
                  {!isWeborder && (
                    <div>
                      <p className="text-xs text-muted-foreground mb-1">VAT / Momsbeløb</p>
                      <p className={`font-bold font-mono text-base ${extractedVat == null ? "text-destructive" : ""}`}>
                        {extractedVat?.toFixed(2) ?? "NOT EXTRACTED"} {extractedVat != null && "DKK"}
                      </p>
                    </div>
                  )}
                  <div>
                    <p className="text-xs text-muted-foreground mb-1">{isWeborder ? "Order Total" : "Total (inkl. moms)"}</p>
                    <p className={`font-bold font-mono text-lg ${!isWeborder && extractedTotal == null ? "text-destructive" : ""}`}>
                      {isWeborder ? lineSumExVat.toFixed(2) : (extractedTotal?.toFixed(2) ?? "NOT EXTRACTED")} DKK
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Cost Center allocation */}
            {!scopedLocation && (
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">Cost Center Allocation</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-xs text-muted-foreground mb-2">Assign each line to a cost center, or select a default for all unassigned lines:</p>
                  <Select value={selectedVenue} onValueChange={(v) => {
                    setSelectedVenue(v);
                    const cc = costCenters.find((c) => c.name === v);
                    if (cc) setLineItems((prev) => prev.map((li) => li.cost_center_id ? li : { ...li, cost_center_id: cc.id }));
                  }}>
                    <SelectTrigger className="w-64 h-8 text-xs"><SelectValue placeholder="Select default venue" /></SelectTrigger>
                    <SelectContent>
                      {costCenters.map((cc) => (
                        <SelectItem key={cc.id} value={cc.name} className="text-xs">{cc.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </CardContent>
              </Card>
            )}

            {/* Line Items Table */}
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base">Line Items ({nonVatLines.length})</CardTitle>
                  <div className="flex items-center gap-3">
                    <div className={`flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full font-medium ${isLineSumBalanced ? "bg-green-500/10 text-green-700 dark:text-green-400" : "bg-destructive/10 text-destructive"}`}>
                      {isLineSumBalanced ? <CheckCircle className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
                      Sum: {lineSumExVat.toFixed(2)} DKK
                    </div>
                    {isEditing && (
                      <Badge variant="secondary" className="text-xs gap-1">
                        <Unlock className="h-3 w-3" /> Edit Mode
                      </Badge>
                    )}
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <div className="rounded-md border overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                         <TableHead className="w-[30px] text-xs">#</TableHead>
                        <TableHead className="min-w-[70px] text-xs">Code</TableHead>
                        <TableHead className="min-w-[140px] text-xs">Product Name</TableHead>
                        <TableHead className="min-w-[120px] text-xs">→ Inventory Product</TableHead>
                        <TableHead className="w-[55px] text-xs text-right">Qty</TableHead>
                        <TableHead className="w-[50px] text-xs">Unit</TableHead>
                        <TableHead className="w-[80px] text-xs text-right">Unit Price</TableHead>
                        <TableHead className="w-[70px] text-xs text-right">Rabat</TableHead>
                        <TableHead className="w-[80px] text-xs text-right">Line Total</TableHead>
                        {(isEditing || lineItems.some(li => li.gross_weight || li.net_weight)) && (
                          <>
                            <TableHead className="w-[60px] text-xs text-right" title="Gross/brutto weight">B (kg)</TableHead>
                            <TableHead className="w-[60px] text-xs text-right" title="Net/netto weight (usable after defrost)">N (kg)</TableHead>
                          </>
                        )}
                        <TableHead className="w-[55px] text-xs text-center">Conf.</TableHead>
                        <TableHead className="w-[75px] text-xs">Storage</TableHead>
                        <TableHead className="w-[35px] text-xs text-center" title="Non-inventory (fee/service)">📦</TableHead>
                        {hasMismatches && <TableHead className="w-[85px] text-xs text-right">Δ Mismatch</TableHead>}
                        {!scopedLocation && <TableHead className="min-w-[130px] text-xs">Cost Center</TableHead>}
                        <TableHead className="w-[30px] text-xs">⚠</TableHead>
                        {isEditing && <TableHead className="w-[60px]"></TableHead>}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {lineItems.map((item, i) => {
                        if (item.is_vat) return null;
                        const analysis = analysisByRow[i];
                        const sFlags = serverFlagsByRow[i] || [];
                        const hasIssues = (analysis?.issues.length || 0) > 0 || sFlags.length > 0;
                        const changed = getChangedFields(i);
                        const conf = analysis?.confidence ?? 100;
                        const mismatch = analysis?.mismatchContribution ?? 0;

                        return (
                          <TableRow key={i} className={`${item.is_non_inventory ? "opacity-50 bg-muted/30" : ""} ${hasIssues ? (conf < 70 ? "bg-destructive/5" : "bg-yellow-500/5") : ""}`}>
                            <TableCell className="p-1.5 text-xs text-muted-foreground">{i + 1}</TableCell>
                            <TableCell className="p-1.5">
                              {isEditing ? (
                                <Input value={item.product_code ?? ""} onChange={(e) => updateLineItem(i, "product_code", e.target.value || null)} className={`h-8 text-xs bg-background border-2 border-input text-foreground focus:border-primary focus:ring-1 focus:ring-primary ${changed.has("product_code") ? "ring-2 ring-yellow-400" : ""}`} placeholder="—" />
                              ) : (
                                <span className="text-xs">{item.product_code ?? "—"}</span>
                              )}
                            </TableCell>
                            <TableCell className="p-1.5">
                              {isEditing ? (
                                <ProductCombobox
                                  products={allProducts}
                                  value={allProducts.find(p => (p.display_name || p.name) === item.description)?.id || null}
                                  onValueChange={(v) => {
                                    if (v) {
                                      const p = allProducts.find(prod => prod.id === v);
                                      if (p) updateLineItem(i, "description", p.display_name || p.name);
                                    }
                                  }}
                                  onCreateNew={(name) => updateLineItem(i, "description", name)}
                                  placeholder={item.description || "Product name..."}
                                  triggerClassName={changed.has("description") ? "ring-2 ring-yellow-400" : ""}
                                />
                              ) : (
                                <span className="text-xs">
                                  {item.description}
                                  {item.producer && (
                                    <span className="ml-1 text-muted-foreground italic">[{item.producer}]</span>
                                  )}
                                </span>
                              )}
                            </TableCell>
                            {/* Inventory Product assignment */}
                            <TableCell className="p-1.5">
                              {(() => {
                                const key = item.product_code?.trim() || (item.description.trim() ? descriptionKey(item.description) : "");
                                const mapped = key ? supplierCodeMap.get(key) : undefined;

                                const handleCreateNew = async (name: string) => {
                                  try {
                                    const { data: newProduct, error } = await supabase
                                      .from("products")
                                      .insert({ name })
                                      .select()
                                      .single();
                                    if (error) throw error;
                                    await queryClient.invalidateQueries({ queryKey: ["products"] });
                                    updateLineItem(i, "manual_product_id", newProduct.id);
                                    toast.success(`Created product "${name}"`);
                                  } catch (err: any) {
                                    toast.error(`Failed to create product: ${err.message}`);
                                  }
                                };

                                // Always show combobox — user can always override
                                return (
                                  <ProductCombobox
                                    products={allProducts}
                                    value={item.manual_product_id || (mapped ? mapped.inventory_product_id : null)}
                                    onValueChange={(v) => {
                                      updateLineItem(i, "manual_product_id", v);
                                      // Auto-fill storage_type from product master
                                      if (v) {
                                        const p = allProducts.find(prod => prod.id === v);
                                        if (p?.storage_type && !item.storage_type) {
                                          updateLineItem(i, "storage_type", p.storage_type);
                                        }
                                      }
                                    }}
                                    onCreateNew={handleCreateNew}
                                  />
                                );
                              })()}
                            </TableCell>
                            <TableCell className="p-1.5 text-right">
                              {isEditing ? (
                                <Input type="number" step="0.01" value={item.quantity ?? ""} onChange={(e) => updateLineItem(i, "quantity", e.target.value ? parseFloat(e.target.value) : null)} className={`h-8 text-xs text-right w-20 min-w-[5rem] bg-background border-2 border-input text-foreground focus:border-primary focus:ring-1 focus:ring-primary ${changed.has("quantity") ? "ring-2 ring-yellow-400" : ""}`} />
                              ) : (
                                <span className={`text-xs font-mono ${!item.quantity && item.quantity !== 0 ? "text-destructive" : ""}`}>{item.quantity ?? "—"}</span>
                              )}
                            </TableCell>
                            <TableCell className="p-1.5">
                              {isEditing ? (
                                <Input value={item.unit ?? ""} onChange={(e) => updateLineItem(i, "unit", e.target.value || null)} className={`h-8 text-xs bg-background border-2 border-input text-foreground focus:border-primary focus:ring-1 focus:ring-primary ${changed.has("unit") ? "ring-2 ring-yellow-400" : ""}`} placeholder="—" />
                              ) : (
                                <div className="flex flex-col">
                                  <span className={`text-xs font-mono ${!item.unit ? "text-muted-foreground" : ""}`}>{item.raw_unit || item.unit || "—"}</span>
                                  {item.normalized_unit && (
                                    <span className="text-[10px] text-muted-foreground">{item.normalized_unit}</span>
                                  )}
                                  {item.raw_unit && !item.normalized_unit && (
                                    <span className="text-[10px] text-destructive">⚠ unknown</span>
                                  )}
                                </div>
                              )}
                            </TableCell>
                            <TableCell className="p-1.5 text-right">
                              {(() => {
                                // Price history suggestion logic
                                const code = item.product_code?.trim();
                                const stats = code ? priceStatsData?.byCode?.[code] : null;
                                const priceDiff = stats && item.unit_price ? Math.abs(item.unit_price - stats.avg_price) / stats.avg_price : 0;
                                const isOutlier = stats && item.unit_price && stats.occurrence_count >= 2 && priceDiff > 0.15;
                                return isEditing ? (
                                  <div className="space-y-0.5">
                                    <Input type="number" step="0.01" value={item.unit_price ?? ""} onChange={(e) => updateLineItem(i, "unit_price", e.target.value ? parseFloat(e.target.value) : null)} className={`h-8 text-xs text-right bg-background border-2 border-input text-foreground focus:border-primary focus:ring-1 focus:ring-primary ${changed.has("unit_price") ? "ring-2 ring-yellow-400" : ""}`} />
                                    {stats && stats.occurrence_count >= 1 && (
                                      <div className="text-[9px] text-muted-foreground text-right">
                                        avg: {stats.avg_price.toFixed(2)}
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  <div className="flex flex-col items-end">
                                    <span className={`text-xs font-mono ${isOutlier ? "text-orange-600 dark:text-orange-400 font-bold" : ""}`}>{item.unit_price?.toFixed(2) ?? "—"}</span>
                                    {isOutlier && (
                                      <span className="text-[9px] text-orange-600 dark:text-orange-400" title={`Typically ${stats.avg_price.toFixed(2)} (${stats.occurrence_count} invoices). Last: ${stats.last_price.toFixed(2)}`}>
                                        ⚠ avg {stats.avg_price.toFixed(2)}
                                      </span>
                                    )}
                                    {stats && !isOutlier && stats.occurrence_count >= 2 && (
                                      <span className="text-[9px] text-green-600 dark:text-green-400" title={`Seen ${stats.occurrence_count}× from this supplier`}>
                                        ✓ {stats.occurrence_count}×
                                      </span>
                                    )}
                                  </div>
                                );
                              })()}
                            </TableCell>
                            {/* Discount / Rabat */}
                            <TableCell className="p-1.5 text-right">
                              {isEditing ? (
                                <Input type="number" step="0.01" value={item.discount ?? ""} onChange={(e) => updateLineItem(i, "discount", e.target.value ? parseFloat(e.target.value) : null)} className={`h-8 text-xs text-right bg-background border-2 border-input text-foreground focus:border-primary focus:ring-1 focus:ring-primary ${changed.has("discount") ? "ring-2 ring-yellow-400" : ""}`} />
                              ) : (
                                <span className={`text-xs font-mono ${item.discount ? "text-orange-600 dark:text-orange-400" : "text-muted-foreground"}`}>{item.discount ? `-${item.discount.toFixed(2)}` : "—"}</span>
                              )}
                            </TableCell>
                            <TableCell className="p-1.5 text-right">
                              {isEditing ? (
                                <Input type="number" step="0.01" value={item.total_price ?? ""} onChange={(e) => updateLineItem(i, "total_price", e.target.value ? parseFloat(e.target.value) : null)} className={`h-8 text-xs text-right bg-background border-2 border-input text-foreground focus:border-primary focus:ring-1 focus:ring-primary ${changed.has("total_price") ? "ring-2 ring-yellow-400" : ""}`} />
                              ) : (
                                <span className="text-xs font-mono font-medium">{item.total_price?.toFixed(2) ?? "—"}</span>
                              )}
                            </TableCell>
                            {/* Weight fields (gross/net) */}
                            {(isEditing || lineItems.some(li => li.gross_weight || li.net_weight)) && (
                              <>
                                <TableCell className="p-1.5 text-right">
                                  {isEditing ? (
                                    <Input type="number" step="0.1" placeholder="—" value={item.gross_weight ?? ""} onChange={(e) => updateLineItem(i, "gross_weight", e.target.value ? parseFloat(e.target.value) : null)} className="h-8 text-xs text-right w-16 bg-background border-2 border-input text-foreground" />
                                  ) : (
                                    <span className="text-xs font-mono text-muted-foreground">{item.gross_weight ?? "—"}</span>
                                  )}
                                </TableCell>
                                <TableCell className="p-1.5 text-right">
                                  {isEditing ? (
                                    <Input type="number" step="0.1" placeholder="—" value={item.net_weight ?? ""} onChange={(e) => updateLineItem(i, "net_weight", e.target.value ? parseFloat(e.target.value) : null)} className="h-8 text-xs text-right w-16 bg-background border-2 border-input text-foreground" />
                                  ) : (
                                    <span className="text-xs font-mono">{item.net_weight ?? "—"}</span>
                                  )}
                                  {item.gross_weight && item.net_weight && item.gross_weight > 0 && (
                                    <span className="text-[9px] text-muted-foreground block">
                                      yield {Math.round((item.net_weight / item.gross_weight) * 100)}%
                                    </span>
                                  )}
                                </TableCell>
                              </>
                            )}
                            {/* Confidence */}
                            <TableCell className="p-1.5 text-center">
                              <span className={`text-[10px] font-bold font-mono ${conf >= 90 ? "text-green-600 dark:text-green-400" : conf >= 70 ? "text-yellow-600 dark:text-yellow-400" : "text-destructive"}`}>
                                {conf}%
                              </span>
                            </TableCell>
                            {/* Storage Type */}
                            <TableCell className="p-1.5">
                              <Select value={item.storage_type || ""} onValueChange={(v) => updateLineItem(i, "storage_type", v || null)}>
                                <SelectTrigger className="h-7 text-[10px] w-[70px]"><SelectValue placeholder="—" /></SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="Fridge" className="text-xs">🌡️ Fridge</SelectItem>
                                  <SelectItem value="Freezer" className="text-xs">❄️ Freezer</SelectItem>
                                  <SelectItem value="Dry" className="text-xs">📦 Dry</SelectItem>
                                </SelectContent>
                              </Select>
                            </TableCell>
                            {/* Non-inventory toggle */}
                            <TableCell className="p-1.5 text-center">
                              <Button
                                variant="ghost"
                                size="icon"
                                className={`h-6 w-6 ${item.is_non_inventory ? "text-orange-600 dark:text-orange-400" : "text-muted-foreground/30"}`}
                                onClick={() => updateLineItem(i, "is_non_inventory", !item.is_non_inventory)}
                                title={item.is_non_inventory ? "Non-inventory (fee/service) — click to mark as inventory" : "Inventory item — click to mark as non-inventory (fee/service)"}
                              >
                                {item.is_non_inventory ? <XCircle className="h-3.5 w-3.5" /> : <Package className="h-3.5 w-3.5" />}
                              </Button>
                            </TableCell>
                            {hasMismatches && (
                              <TableCell className="p-1.5 text-right">
                                {Math.abs(mismatch) > 0.05 ? (
                                  <span className={`text-xs font-mono font-bold ${mismatch > 0 ? "text-destructive" : "text-yellow-600 dark:text-yellow-400"}`}>
                                    {mismatch > 0 ? "+" : ""}{mismatch.toFixed(2)}
                                  </span>
                                ) : (
                                  <span className="text-xs text-muted-foreground">—</span>
                                )}
                              </TableCell>
                            )}
                            {!scopedLocation && (
                              <TableCell className="p-1.5">
                                <Select value={item.cost_center_id || ""} onValueChange={(v) => updateLineItem(i, "cost_center_id", v || null)}>
                                  <SelectTrigger className="h-7 text-xs"><SelectValue placeholder="—" /></SelectTrigger>
                                  <SelectContent>
                                    {costCenters.map((cc) => (
                                      <SelectItem key={cc.id} value={cc.id} className="text-xs">{cc.name}</SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </TableCell>
                            )}
                            <TableCell className="p-1.5">
                              {hasIssues && (
                                <Collapsible>
                                  <CollapsibleTrigger asChild>
                                    <Button variant="ghost" size="icon" className="h-6 w-6" title={analysis?.issues.map(f => f.message).join(", ")}>
                                      <AlertTriangle className={`h-3.5 w-3.5 ${conf < 70 ? "text-destructive" : "text-yellow-500"}`} />
                                    </Button>
                                  </CollapsibleTrigger>
                                  <CollapsibleContent className="absolute z-10 bg-popover border rounded-md p-2 shadow-lg max-w-[300px] mt-1 space-y-1">
                                    {analysis?.issues.map((f, fi) => (
                                      <p key={fi} className={`text-xs ${f.type === "error" ? "text-destructive" : "text-yellow-600 dark:text-yellow-400"}`}>
                                        {f.type === "error" ? "✗" : "⚠"} {f.message}
                                      </p>
                                    ))}
                                    {sFlags.map((sf, si) => (
                                      <p key={`s${si}`} className="text-xs text-destructive">⚡ {sf.message}</p>
                                    ))}
                                    {analysis?.suggestions && analysis.suggestions.length > 0 && (
                                      <div className="border-t pt-1 mt-1">
                                        <p className="text-[10px] font-medium text-muted-foreground mb-0.5">Suggested corrections:</p>
                                        {analysis.suggestions.map((s, si) => (
                                          <p key={`sug${si}`} className="text-xs text-blue-600 dark:text-blue-400">
                                            💡 {s.field}: {s.extracted} → {s.suggested}
                                          </p>
                                        ))}
                                      </div>
                                    )}
                                  </CollapsibleContent>
                                </Collapsible>
                              )}
                            </TableCell>
                            {isEditing && (
                              <TableCell className="p-1.5">
                                <div className="flex gap-0.5">
                                  <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => duplicateLineItem(i)} title="Split line">
                                    <Copy className="h-3 w-3 text-muted-foreground" />
                                  </Button>
                                  <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => removeLineItem(i)}>
                                    <Trash2 className="h-3 w-3 text-destructive" />
                                  </Button>
                                </div>
                              </TableCell>
                            )}
                          </TableRow>
                        );
                      })}

                      {/* Sum row */}
                      <TableRow className="border-t-2 font-semibold">
                        <TableCell colSpan={scopedLocation ? 8 : 9} className="p-1.5 text-xs text-right">
                          Line Items Sum (ex. VAT):
                        </TableCell>
                        <TableCell className={`p-1.5 text-right text-xs font-mono font-bold ${!isLineSumBalanced ? "text-destructive" : "text-green-600 dark:text-green-400"}`}>
                          {lineSumExVat.toFixed(2)} DKK
                        </TableCell>
                        {hasMismatches && (
                          <TableCell className="p-1.5 text-right text-xs font-mono font-bold text-destructive">
                            {mismatchSum > 0 ? "+" : ""}{mismatchSum.toFixed(2)}
                          </TableCell>
                        )}
                        <TableCell className="p-1.5" colSpan={isEditing ? 2 : 1}></TableCell>
                      </TableRow>
                    </TableBody>
                  </Table>
                </div>

                {isEditing && (
                  <div className="flex gap-2 mt-3">
                    <Button variant="ghost" size="sm" className="text-xs gap-1" onClick={addLineItem}>
                      <Plus className="h-3 w-3" /> Add line
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Suspicious rows detail — ranked by mismatch contribution */}
            {suspiciousCount > 0 && (
              <Card className="border-yellow-500/30">
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm text-yellow-600 dark:text-yellow-400 flex items-center gap-1.5">
                      <AlertTriangle className="h-4 w-4" />
                      {suspiciousCount} Suspicious Row{suspiciousCount > 1 ? "s" : ""} — Most Likely Sources of Discrepancy
                    </CardTitle>
                    {hasMismatches && (
                      <Badge variant="outline" className="text-destructive border-destructive/30 text-[10px]">
                        Total Δ: {mismatchSum > 0 ? "+" : ""}{mismatchSum.toFixed(2)} DKK
                      </Badge>
                    )}
                  </div>
                  {reconSummary.totalDiff !== 0 && (
                    <p className="text-xs text-muted-foreground mt-1">
                      Subtotal diff: {reconSummary.totalDiff > 0 ? "+" : ""}{reconSummary.totalDiff.toFixed(2)} DKK
                      {" · "}Explained by rows: {reconSummary.explainedByRows > 0 ? "+" : ""}{reconSummary.explainedByRows.toFixed(2)} DKK
                      {reconSummary.isFullyExplained
                        ? " · ✓ Fully explained"
                        : ` · Unexplained: ${reconSummary.unexplained > 0 ? "+" : ""}${reconSummary.unexplained.toFixed(2)} DKK`}
                    </p>
                  )}
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="rounded-md border overflow-hidden">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="text-xs w-[40px]">Row</TableHead>
                          <TableHead className="text-xs">Product</TableHead>
                          <TableHead className="text-xs text-center w-[55px]">Conf.</TableHead>
                          <TableHead className="text-xs text-right w-[90px]">Δ Amount</TableHead>
                          <TableHead className="text-xs">Issues</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {rankedSuspicious.map((analysis) => {
                          const item = lineItems[analysis.index];
                          return (
                            <TableRow key={analysis.index} className={analysis.confidence < 70 ? "bg-destructive/5" : ""}>
                              <TableCell className="p-2 text-xs font-medium">{analysis.index + 1}</TableCell>
                              <TableCell className="p-2 text-xs">{item?.description?.slice(0, 40)}</TableCell>
                              <TableCell className="p-2 text-center">
                                <span className={`text-[10px] font-bold font-mono ${analysis.confidence >= 90 ? "text-green-600 dark:text-green-400" : analysis.confidence >= 70 ? "text-yellow-600 dark:text-yellow-400" : "text-destructive"}`}>
                                  {analysis.confidence}%
                                </span>
                              </TableCell>
                              <TableCell className="p-2 text-right">
                                {Math.abs(analysis.mismatchContribution) > 0.05 ? (
                                  <span className="text-xs font-mono font-bold text-destructive">
                                    {analysis.mismatchContribution > 0 ? "+" : ""}{analysis.mismatchContribution.toFixed(2)}
                                  </span>
                                ) : (
                                  <span className="text-xs text-muted-foreground">—</span>
                                )}
                              </TableCell>
                              <TableCell className="p-2">
                                <div className="space-y-0.5">
                                  {analysis.issues.map((f, fi) => (
                                    <p key={fi} className={`text-xs ${f.type === "error" ? "text-destructive" : "text-muted-foreground"}`}>
                                      {f.type === "error" ? "✗" : "⚠"} {f.message}
                                    </p>
                                  ))}
                                </div>
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>

                  {/* Suggested corrections panel */}
                  {rankedSuspicious.some((a) => a.suggestions.length > 0) && (
                    <div className="rounded-lg border border-blue-500/30 bg-blue-500/5 p-4">
                      <div className="flex items-start gap-2 mb-3">
                        <Lightbulb className="h-4 w-4 text-blue-500 mt-0.5 shrink-0" />
                        <div>
                          <p className="text-sm font-semibold text-blue-700 dark:text-blue-400">Suggested Corrections</p>
                          <p className="text-xs text-muted-foreground">These are likely OCR misreads. Review against the original invoice before applying.</p>
                        </div>
                      </div>
                      <div className="space-y-3">
                        {rankedSuspicious.filter((a) => a.suggestions.length > 0).map((analysis) => {
                          const item = lineItems[analysis.index];
                          return (
                            <div key={analysis.index} className="rounded-md border bg-card p-3">
                              <p className="text-xs font-medium mb-1.5">
                                Row {analysis.index + 1}: {item?.description?.slice(0, 50)}
                              </p>
                              <div className="space-y-1.5">
                                {analysis.suggestions.map((sug, si) => (
                                  <div key={si} className="flex items-start gap-2 text-xs">
                                    <span className="text-blue-500 shrink-0">💡</span>
                                    <div>
                                      <span className="font-medium">{sug.field}:</span>{" "}
                                      <span className="line-through text-muted-foreground">{sug.extracted}</span>{" → "}
                                      <span className="font-semibold text-blue-700 dark:text-blue-400">{sug.suggested}</span>
                                      <p className="text-muted-foreground text-[10px] mt-0.5">{sug.reason}</p>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {/* Packaging conversion warnings */}
            {conversionValidationIssues.length > 0 && (
              <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-4">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="h-5 w-5 text-destructive mt-0.5 shrink-0" />
                  <div className="flex-1 space-y-3">
                    <div>
                      <p className="text-sm font-semibold text-destructive">
                        ⚠️ {conversionValidationIssues.length} line(s) need resolution
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        Click "Resolve" to map the product and define its packaging conversion. The system will remember your choices for future invoices.
                      </p>
                    </div>

                    <div className="space-y-2">
                      {conversionValidationIssues.slice(0, 12).map((item) => {
                        const detection = detectPackaging(item.description, item.unit);
                        const nonVatItem = nonVatLines[item.index];

                        return (
                          <div key={item.index} className="rounded-md border border-border bg-background/60 p-2.5 flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-mono text-destructive flex-1 min-w-0">
                              • {item.description.slice(0, 55)}{item.description.length > 55 ? "…" : ""}
                              {" — "}<span className="font-bold">{item.unit}</span>
                            </span>

                            {detection.confidence >= 0.3 && (
                              <Badge variant="outline" className="text-[10px] border-green-500/40 text-green-700 dark:text-green-400 shrink-0">
                                🧠 {detection.notes.join(" • ")}
                              </Badge>
                            )}

                            <Badge variant="secondary" className="text-[10px] shrink-0">
                              {item.reason === "missing_mapping" ? "needs mapping" : "needs conversion"}
                            </Badge>

                            <Button
                              size="sm"
                              variant="outline"
                              className="text-xs h-7 shrink-0 gap-1"
                              onClick={() => {
                                setResolverModalLine({
                                  index: item.index,
                                  description: item.description,
                                  unit: item.unit,
                                  quantity: nonVatItem?.quantity || 1,
                                  unitPrice: nonVatItem?.unit_price || 0,
                                  totalPrice: nonVatItem?.total_price || 0,
                                  productCode: nonVatItem?.product_code,
                                  reason: item.reason,
                                  productId: item.productId,
                                  grossWeight: nonVatItem?.gross_weight,
                                  netWeight: nonVatItem?.net_weight,
                                });
                              }}
                            >
                              <Wrench className="h-3 w-3" /> Resolve
                            </Button>
                          </div>
                        );
                      })}
                      {conversionValidationIssues.length > 12 && (
                        <p className="text-xs text-muted-foreground">…and {conversionValidationIssues.length - 12} more</p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Resolver Modal */}
            {resolverModalLine && (
              <InvoiceLineResolverModal
                open={!!resolverModalLine}
                onOpenChange={(open) => { if (!open) setResolverModalLine(null); }}
                line={resolverModalLine}
                supplierId={matchedSupplierId}
                products={allProducts}
                onResolved={(result) => {
                  // Mark line as resolved (packaging confirmed)
                  setResolvedLineIndices((prev) => new Set([...prev, result.lineIndex]));
                  // Update line item with resolved product (if provided)
                  const nonVatIndices = lineItems.map((li, i) => li.is_vat ? -1 : i).filter(i => i >= 0);
                  const actualIdx = nonVatIndices[result.lineIndex];
                  if (actualIdx != null && actualIdx >= 0 && result.productId) {
                    setLineItems((prev) => prev.map((li, idx) =>
                      idx === actualIdx ? { ...li, manual_product_id: result.productId! } : li
                    ));
                  }
                  // Invalidate queries to refresh conversion + packaging rule data
                  queryClient.invalidateQueries({ queryKey: ["active_pack_conversions"] });
                  queryClient.invalidateQueries({ queryKey: ["product_pack_conversions"] });
                  queryClient.invalidateQueries({ queryKey: ["supplier_product_map"] });
                  queryClient.invalidateQueries({ queryKey: ["supplier_packaging_rules"] });
                  setResolverModalLine(null);
                }}
              />
            )}

            {/* Action bar */}
            {/* Unit-cost sanity warnings */}
            {costAnomalies.length > 0 && (
              <div className="rounded-lg border border-orange-500/40 bg-orange-500/5 p-4">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="h-5 w-5 text-orange-600 mt-0.5 shrink-0" />
                  <div className="flex-1">
                    <p className="text-sm font-semibold text-orange-700 dark:text-orange-400">
                      ⚠️ {costAnomalies.length} line(s) with price changes — please verify
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      These prices differ significantly from what you usually pay. Check if the supplier changed the packaging size, quantity per unit, or if you ordered a different variant.
                    </p>
                    <div className="mt-2 space-y-1.5">
                      {costAnomalies.slice(0, 5).map((a) => (
                        <div key={a.index} className="text-xs font-mono text-orange-700 dark:text-orange-300">
                          <p>
                            • {a.description.slice(0, 40)}{a.description.length > 40 ? "…" : ""} — <span className="font-bold">{a.currentCost.toFixed(2)} kr</span> vs avg <span className="font-bold">{a.expectedCost.toFixed(2)} kr</span>
                            {a.typicalUnit && <span className="text-muted-foreground"> (typical: {a.typicalUnit})</span>}
                            <span className="ml-1 text-orange-600">({a.ratio > 1 ? `${a.ratio.toFixed(0)}× higher` : `${(1/a.ratio).toFixed(0)}× lower`})</span>
                          </p>
                          <p className="text-[10px] text-muted-foreground ml-3 mt-0.5">
                            {a.ratio > 1
                              ? "💡 Did the supplier reduce the pack size? Or was a different (smaller) variant ordered?"
                              : "💡 Did the supplier increase the pack size? Or was a bulk/larger variant ordered?"}
                          </p>
                        </div>
                      ))}
                      {costAnomalies.length > 5 && (
                        <p className="text-xs text-muted-foreground">…and {costAnomalies.length - 5} more</p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between border-t pt-5 pb-8">
              <div className="text-xs text-muted-foreground">
                {isEditing ? (
                  <span className="flex items-center gap-1 text-yellow-600 dark:text-yellow-400">
                    <Unlock className="h-3 w-3" /> Edit mode — fields are unlocked
                  </span>
                ) : (
                  <span className="flex items-center gap-1">
                    <Lock className="h-3 w-3" /> Read-only — click "Enable Edit" to modify
                  </span>
                )}
              </div>
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => navigate("/purchases" + (scopedLocation ? `?location=${encodeURIComponent(scopedLocation)}` : ""))}>
                  Cancel
                </Button>
                {!isEditing && canConfirmNormally && (
                  <Button
                    onClick={handleConfirmAndSave}
                    className="gap-1.5"
                    disabled={saving || reviewStatus === "confirmed"}
                  >
                    {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                    Confirm & Save
                  </Button>
                )}
                {!isEditing && !canConfirmNormally && !forceConfirm && canForceConfirm && (
                  <Button
                    variant="destructive"
                    className="gap-1.5"
                    disabled={saving || reviewStatus === "confirmed" || lineItems.length === 0}
                    onClick={() => {
                      setForceConfirm(true);
                      toast.warning("Force mode enabled — you take responsibility for data accuracy.", { duration: 4000 });
                    }}
                  >
                    <ShieldAlert className="h-4 w-4" /> Force Confirm
                  </Button>
                )}
                {!isEditing && forceConfirm && !canConfirmNormally && canForceConfirm && (
                  <Button
                    variant="destructive"
                    className="gap-1.5"
                    disabled={saving || reviewStatus === "confirmed"}
                    onClick={handleConfirmAndSave}
                  >
                    {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldAlert className="h-4 w-4" />}
                    Confirm & Save (Forced)
                  </Button>
                )}
                {isEditing && (
                  <Button onClick={() => setIsEditing(false)} className="gap-1.5">
                    <Lock className="h-4 w-4" /> Done Editing
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
