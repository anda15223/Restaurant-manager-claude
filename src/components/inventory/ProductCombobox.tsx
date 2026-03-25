import { useState, useMemo } from "react";
import { Check, ChevronsUpDown, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from "@/components/ui/command";
import {
  Popover, PopoverContent, PopoverTrigger,
} from "@/components/ui/popover";

interface Product {
  id: string;
  name: string;
  display_name?: string | null;
  is_active?: boolean;
  category?: string | null;
}

interface ProductComboboxProps {
  products: Product[];
  value: string | null;
  onValueChange: (value: string | null) => void;
  onCreateNew?: (searchTerm: string) => void;
  placeholder?: string;
  className?: string;
  triggerClassName?: string;
}

export function ProductCombobox({
  products,
  value,
  onValueChange,
  onCreateNew,
  placeholder = "Auto-match",
  className,
  triggerClassName,
}: ProductComboboxProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");

  const sortedProducts = useMemo(
    () =>
      products
        .filter((p) => p.is_active !== false)
        .sort((a, b) =>
          (a.display_name || a.name).localeCompare(b.display_name || b.name)
        ),
    [products]
  );

  const selectedProduct = value
    ? products.find((p) => p.id === value)
    : null;

  const displayLabel = selectedProduct
    ? (selectedProduct.display_name || selectedProduct.name)
    : placeholder;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className={cn(
            "h-7 w-full justify-between text-xs font-normal px-2",
            value && "ring-2 ring-green-400",
            !value && "text-muted-foreground",
            triggerClassName
          )}
        >
          <span className="truncate">{displayLabel}</span>
          <ChevronsUpDown className="ml-1 h-3 w-3 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className={cn("w-[280px] p-0", className)} align="start">
        <Command>
          <CommandInput placeholder="Search products..." className="h-8 text-xs" onValueChange={setSearch} />
          <CommandList>
            <CommandEmpty className="py-2 text-xs text-center text-muted-foreground">
              No product found.
              {onCreateNew && search.trim() && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="mt-1 w-full text-xs text-primary"
                  onClick={() => {
                    onCreateNew(search.trim());
                    setOpen(false);
                    setSearch("");
                  }}
                >
                  <Plus className="mr-1 h-3 w-3" /> Create "{search.trim()}"
                </Button>
              )}
            </CommandEmpty>
            <CommandGroup>
              <CommandItem
                value="__auto__"
                onSelect={() => {
                  onValueChange(null);
                  setOpen(false);
                }}
                className="text-xs text-muted-foreground"
              >
                <Check className={cn("mr-1.5 h-3 w-3", !value ? "opacity-100" : "opacity-0")} />
                Auto-match
              </CommandItem>
              {sortedProducts.map((p) => (
                <CommandItem
                  key={p.id}
                  value={p.display_name || p.name}
                  onSelect={() => {
                    onValueChange(p.id);
                    setOpen(false);
                  }}
                  className="text-xs"
                >
                  <Check className={cn("mr-1.5 h-3 w-3", value === p.id ? "opacity-100" : "opacity-0")} />
                  {p.display_name || p.name}
                </CommandItem>
              ))}
              {onCreateNew && search.trim() && (
                <CommandItem
                  value={`__create__${search}`}
                  onSelect={() => {
                    onCreateNew(search.trim());
                    setOpen(false);
                    setSearch("");
                  }}
                  className="text-xs text-primary"
                >
                  <Plus className="mr-1.5 h-3 w-3" />
                  Create new: "{search.trim()}"
                </CommandItem>
              )}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
