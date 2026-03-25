import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

interface ConsumptionResult {
  success: boolean;
  location: string;
  date_from: string;
  date_to: string;
  sales_lines_found: number;
  sales_lines_with_recipes: number;
  consumption_records_created: number;
  inventory_movements_posted: number;
}

export function useCalculateConsumption() {
  const [isCalculating, setIsCalculating] = useState(false);
  const [lastResult, setLastResult] = useState<ConsumptionResult | null>(null);

  const calculate = async (params: {
    location: string;
    date?: string;
    date_from?: string;
    date_to?: string;
  }) => {
    setIsCalculating(true);
    try {
      const { data, error } = await supabase.functions.invoke("calculate-consumption", {
        body: params,
      });

      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      setLastResult(data);
      return data as ConsumptionResult;
    } catch (err: any) {
      toast.error(`Consumption calculation failed: ${err.message}`);
      throw err;
    } finally {
      setIsCalculating(false);
    }
  };

  return { calculate, isCalculating, lastResult };
}
