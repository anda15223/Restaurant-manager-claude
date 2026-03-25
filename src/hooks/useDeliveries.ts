import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

export interface DeliveryRequest {
  id: string;
  location_id: string;
  product_id: string;
  quantity_requested: number;
  status: string;
  requested_by: string | null;
  date: string;
  created_at: string;
  updated_at: string;
  products?: { name: string } | null;
  locations?: { name: string } | null;
}

export interface DeliveryExecution {
  id: string;
  request_id: string;
  product_id: string;
  quantity_delivered: number;
  delivered_by: string | null;
  date: string;
  created_at: string;
  products?: { name: string } | null;
}

export function useDeliveryRequests(status?: string) {
  return useQuery({
    queryKey: ["delivery_requests", status],
    queryFn: async () => {
      let query = supabase
        .from("delivery_requests")
        .select("*, products(name), locations(name)")
        .order("created_at", { ascending: false });
      if (status) query = query.eq("status", status);
      const { data, error } = await query;
      if (error) throw error;
      return data as DeliveryRequest[];
    },
  });
}

export function useCreateDeliveryRequest() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (req: { location_id: string; product_id: string; quantity_requested: number }) => {
      const { data, error } = await supabase
        .from("delivery_requests")
        .insert({ ...req, requested_by: user?.id })
        .select("*, products(name), locations(name)")
        .single();
      if (error) throw error;
      return data as DeliveryRequest;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["delivery_requests"] }),
  });
}

export function useUpdateDeliveryRequestStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const { error } = await supabase.from("delivery_requests").update({ status }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["delivery_requests"] }),
  });
}

export function useDeliveryExecutions(requestId?: string) {
  return useQuery({
    queryKey: ["delivery_executions", requestId],
    queryFn: async () => {
      let query = supabase
        .from("delivery_execution")
        .select("*, products(name)")
        .order("created_at", { ascending: false });
      if (requestId) query = query.eq("request_id", requestId);
      const { data, error } = await query;
      if (error) throw error;
      return data as DeliveryExecution[];
    },
  });
}

export function useCreateDeliveryExecution() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (exec: { request_id: string; product_id: string; quantity_delivered: number }) => {
      const { data, error } = await supabase
        .from("delivery_execution")
        .insert({ ...exec, delivered_by: user?.id })
        .select()
        .single();
      if (error) throw error;
      return data as DeliveryExecution;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["delivery_executions"] });
      qc.invalidateQueries({ queryKey: ["delivery_requests"] });
    },
  });
}
