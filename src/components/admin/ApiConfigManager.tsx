import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Key, Eye, EyeOff, Save, Loader2, CheckCircle2, AlertCircle, Plus, Trash2 } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { useLocations } from "@/hooks/useLocations";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter, DialogClose } from "@/components/ui/dialog";

const ONLINEPOS_KEYS = [
  { key: "token", label: "API Token", placeholder: "Enter OnlinePOS API token" },
  { key: "firma_id", label: "Firma ID", placeholder: "Enter OnlinePOS Firma ID" },
  { key: "token_old", label: "Legacy Token (optional)", placeholder: "Old account token for historical data" },
  { key: "firma_id_old", label: "Legacy Firma ID (optional)", placeholder: "Old account Firma ID" },
  { key: "legacy_cutoff_date", label: "Legacy Cutoff Date (optional)", placeholder: "YYYY-MM-DD" },
];

const PLANDAY_KEYS = [
  { key: "client_id", label: "Client ID", placeholder: "Enter Planday Client ID" },
  { key: "refresh_token", label: "Refresh Token", placeholder: "Enter Planday Refresh Token" },
];

const PLANDAY_LOCATION_KEYS = [
  { key: "department_id", label: "Department ID", placeholder: "Enter Planday Department ID" },
];

interface ApiConfig {
  id: string;
  location: string;
  service: string;
  config_key: string;
  config_value: string;
  updated_at: string;
}

function useApiConfigs() {
  return useQuery({
    queryKey: ["api-configurations"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("api_configurations")
        .select("*")
        .order("location", { ascending: true });

      if (error) throw error;
      return data as ApiConfig[];
    },
  });
}

function useSaveConfig() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ location, service, config_key, config_value }: {
      location: string;
      service: string;
      config_key: string;
      config_value: string;
    }) => {
      const { error } = await supabase
        .from("api_configurations")
        .upsert(
          { location, service, config_key, config_value, updated_by: (await supabase.auth.getUser()).data.user?.id },
          { onConflict: "location,service,config_key" }
        );

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["api-configurations"] });
    },
  });
}

function MaskedValue({ value }: { value: string }) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="flex items-center gap-1">
      <span className="text-xs font-mono text-muted-foreground">
        {visible ? value : `${value.substring(0, 4)}${"•".repeat(Math.min(value.length - 4, 20))}`}
      </span>
      <Button
        variant="ghost"
        size="icon"
        className="h-5 w-5"
        onClick={() => setVisible(!visible)}
      >
        {visible ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
      </Button>
    </div>
  );
}

function ConfigField({
  label,
  placeholder,
  currentValue,
  onSave,
  isSaving,
}: {
  label: string;
  placeholder: string;
  currentValue?: string;
  onSave: (value: string) => void;
  isSaving: boolean;
}) {
  const [value, setValue] = useState("");
  const [editing, setEditing] = useState(false);

  const handleSave = () => {
    if (!value.trim()) return;
    onSave(value.trim());
    setValue("");
    setEditing(false);
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <Label className="text-xs font-medium">{label}</Label>
        {currentValue ? (
          <Badge variant="outline" className="gap-1 text-[10px] text-green-600 border-green-200 bg-green-50 dark:bg-green-950/20 dark:border-green-800 dark:text-green-400">
            <CheckCircle2 className="h-2.5 w-2.5" />
            Configured
          </Badge>
        ) : (
          <Badge variant="outline" className="gap-1 text-[10px] text-amber-600 border-amber-200 bg-amber-50 dark:bg-amber-950/20 dark:border-amber-800 dark:text-amber-400">
            <AlertCircle className="h-2.5 w-2.5" />
            Not set
          </Badge>
        )}
      </div>
      {currentValue && !editing && (
        <div className="flex items-center justify-between rounded-md border bg-muted/30 px-3 py-1.5">
          <MaskedValue value={currentValue} />
          <Button variant="ghost" size="sm" className="h-6 text-xs" onClick={() => setEditing(true)}>
            Update
          </Button>
        </div>
      )}
      {(!currentValue || editing) && (
        <div className="flex gap-2">
          <Input
            type="password"
            placeholder={placeholder}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="h-8 text-xs"
          />
          <Button
            size="sm"
            className="h-8 gap-1"
            onClick={handleSave}
            disabled={!value.trim() || isSaving}
          >
            {isSaving ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />}
            Save
          </Button>
          {editing && (
            <Button variant="ghost" size="sm" className="h-8" onClick={() => { setEditing(false); setValue(""); }}>
              Cancel
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function LocationPosConfig({
  location,
  configs,
  saveConfig,
  isSaving,
}: {
  location: string;
  configs: ApiConfig[];
  saveConfig: ReturnType<typeof useSaveConfig>;
  isSaving: boolean;
}) {
  const getConfigValue = (key: string) =>
    configs.find((c) => c.location === location && c.service === "onlinepos" && c.config_key === key)?.config_value;

  const hasRequiredKeys = getConfigValue("token") && getConfigValue("firma_id");

  return (
    <Card className="border-border/50">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm font-semibold">{location}</CardTitle>
          {hasRequiredKeys ? (
            <Badge className="bg-green-100 text-green-700 hover:bg-green-100 dark:bg-green-950 dark:text-green-400">
              Connected
            </Badge>
          ) : (
            <Badge variant="secondary">Not connected</Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {ONLINEPOS_KEYS.map((field) => (
          <ConfigField
            key={field.key}
            label={field.label}
            placeholder={field.placeholder}
            currentValue={getConfigValue(field.key)}
            isSaving={isSaving}
            onSave={(value) => {
              saveConfig.mutate(
                { location, service: "onlinepos", config_key: field.key, config_value: value },
                {
                  onSuccess: () => toast.success(`${field.label} saved for ${location}`),
                  onError: (err) => toast.error(`Failed to save: ${err.message}`),
                }
              );
            }}
          />
        ))}
      </CardContent>
    </Card>
  );
}

function PlandayGlobalConfig({
  configs,
  saveConfig,
  isSaving,
}: {
  configs: ApiConfig[];
  saveConfig: ReturnType<typeof useSaveConfig>;
  isSaving: boolean;
}) {
  const getGlobalValue = (key: string) =>
    configs.find((c) => c.location === "_global" && c.service === "planday" && c.config_key === key)?.config_value;

  return (
    <Card className="border-primary/20 bg-primary/5">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-semibold">Global Planday Credentials</CardTitle>
        <CardDescription className="text-xs">
          These credentials are shared across all locations
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {PLANDAY_KEYS.map((field) => (
          <ConfigField
            key={field.key}
            label={field.label}
            placeholder={field.placeholder}
            currentValue={getGlobalValue(field.key)}
            isSaving={isSaving}
            onSave={(value) => {
              saveConfig.mutate(
                { location: "_global", service: "planday", config_key: field.key, config_value: value },
                {
                  onSuccess: () => toast.success(`Planday ${field.label} saved`),
                  onError: (err) => toast.error(`Failed to save: ${err.message}`),
                }
              );
            }}
          />
        ))}
      </CardContent>
    </Card>
  );
}

function LocationPlandayConfig({
  location,
  configs,
  saveConfig,
  isSaving,
}: {
  location: string;
  configs: ApiConfig[];
  saveConfig: ReturnType<typeof useSaveConfig>;
  isSaving: boolean;
}) {
  const getConfigValue = (key: string) =>
    configs.find((c) => c.location === location && c.service === "planday" && c.config_key === key)?.config_value;

  return (
    <Card className="border-border/50">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm font-semibold">{location}</CardTitle>
          {getConfigValue("department_id") ? (
            <Badge className="bg-green-100 text-green-700 hover:bg-green-100 dark:bg-green-950 dark:text-green-400">
              Connected
            </Badge>
          ) : (
            <Badge variant="secondary">Not connected</Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {PLANDAY_LOCATION_KEYS.map((field) => (
          <ConfigField
            key={field.key}
            label={field.label}
            placeholder={field.placeholder}
            currentValue={getConfigValue(field.key)}
            isSaving={isSaving}
            onSave={(value) => {
              saveConfig.mutate(
                { location, service: "planday", config_key: field.key, config_value: value },
                {
                  onSuccess: () => toast.success(`${field.label} saved for ${location}`),
                  onError: (err) => toast.error(`Failed to save: ${err.message}`),
                }
              );
            }}
          />
        ))}
      </CardContent>
    </Card>
  );
}

function AddLocationDialog({ existingLocations, onAdd }: { existingLocations: string[]; onAdd: (name: string) => void }) {
  const [name, setName] = useState("");
  const [open, setOpen] = useState(false);

  const handleAdd = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    if (existingLocations.includes(trimmed)) {
      toast.error("Location already exists");
      return;
    }
    onAdd(trimmed);
    setName("");
    setOpen(false);
    toast.success(`Location "${trimmed}" added`);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="gap-1.5">
          <Plus className="h-3.5 w-3.5" />
          Add Location
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add New Location</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <Label>Location Name</Label>
          <Input
            placeholder="e.g. The Fish Project Copenhagen"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleAdd()}
          />
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">Cancel</Button>
          </DialogClose>
          <Button onClick={handleAdd} disabled={!name.trim()}>
            Add Location
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ApiConfigManager() {
  const { data: configs = [], isLoading } = useApiConfigs();
  const { data: locationItems = [] } = useLocations();
  const saveConfig = useSaveConfig();
  const [customLocations, setCustomLocations] = useState<string[]>([]);

  const defaultLocationIds = locationItems.map((l) => l.id);
  // Merge hook locations with any locally-added custom ones
  const allLocations = Array.from(new Set([...defaultLocationIds, ...customLocations])).sort();

  const handleAddLocation = (name: string) => {
    setCustomLocations((prev) => [...prev, name]);
  };

  const handleRemoveCustomLocation = (name: string) => {
    // Only allow removing locations that aren't in defaults and have no configs
    const hasConfigs = configs.some((c) => c.location === name);
    if (hasConfigs) {
      toast.error("Cannot remove a location that has saved configurations. Delete its configs first.");
      return;
    }
    setCustomLocations((prev) => prev.filter((l) => l !== name));
    toast.success(`Location "${name}" removed`);
  };

  if (isLoading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10">
              <Key className="h-4 w-4 text-primary" />
            </div>
            <div>
              <CardTitle className="text-base">API Configurations</CardTitle>
              <CardDescription className="text-xs">
                Manage OnlinePOS and Planday API credentials for each location
              </CardDescription>
            </div>
          </div>
          <AddLocationDialog existingLocations={allLocations} onAdd={handleAddLocation} />
        </div>
      </CardHeader>
      <CardContent>
        <Tabs defaultValue="onlinepos">
          <TabsList className="mb-4">
            <TabsTrigger value="onlinepos">OnlinePOS</TabsTrigger>
            <TabsTrigger value="planday">Planday</TabsTrigger>
          </TabsList>

          <TabsContent value="onlinepos" className="space-y-4">
            <p className="text-xs text-muted-foreground">
              Configure OnlinePOS API credentials for each restaurant location. You need a Token and Firma ID from your OnlinePOS account.
            </p>
            {allLocations.map((loc) => (
              <div key={loc} className="relative">
                {!defaultLocationIds.includes(loc) && !configs.some((c) => c.location === loc) && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="absolute right-2 top-2 h-6 w-6 text-muted-foreground hover:text-destructive z-10"
                    onClick={() => handleRemoveCustomLocation(loc)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
                <LocationPosConfig
                  location={loc}
                  configs={configs}
                  saveConfig={saveConfig}
                  isSaving={saveConfig.isPending}
                />
              </div>
            ))}
          </TabsContent>

          <TabsContent value="planday" className="space-y-4">
            <p className="text-xs text-muted-foreground">
              Configure Planday API credentials. The Client ID and Refresh Token are shared globally, while each location needs its Department ID.
            </p>
            <PlandayGlobalConfig
              configs={configs}
              saveConfig={saveConfig}
              isSaving={saveConfig.isPending}
            />
            {allLocations.map((loc) => (
              <LocationPlandayConfig
                key={loc}
                location={loc}
                configs={configs}
                saveConfig={saveConfig}
                isSaving={saveConfig.isPending}
              />
            ))}
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
}
