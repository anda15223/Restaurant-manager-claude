import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Trash2, Warehouse, MapPin, Layers } from "lucide-react";
import { toast } from "sonner";
import {
  useStorageGroups,
  useStorageGroupMembers,
  useStorageZones,
  useCreateStorageGroup,
  useDeleteStorageGroup,
  useAddGroupMember,
  useRemoveGroupMember,
  useCreateStorageZone,
  useDeleteStorageZone,
} from "@/hooks/useSharedStorage";
import { useLocationsNew } from "@/hooks/useLocationsNew";

export function SharedStorageManager() {
  const { data: groups = [], isLoading: groupsLoading } = useStorageGroups();
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [newGroupName, setNewGroupName] = useState("");
  const [newZoneName, setNewZoneName] = useState("");
  const [addLocationId, setAddLocationId] = useState("");

  const { data: members = [] } = useStorageGroupMembers(selectedGroupId ?? undefined);
  const { data: zones = [] } = useStorageZones(selectedGroupId ?? undefined);
  const { data: allLocations = [] } = useLocationsNew();

  const createGroup = useCreateStorageGroup();
  const deleteGroup = useDeleteStorageGroup();
  const addMember = useAddGroupMember();
  const removeMember = useRemoveGroupMember();
  const createZone = useCreateStorageZone();
  const deleteZone = useDeleteStorageZone();

  const memberLocationIds = new Set(members.map((m) => m.location_id));
  const availableLocations = allLocations.filter((l) => !memberLocationIds.has(l.id));

  const handleCreateGroup = async () => {
    const name = newGroupName.trim();
    if (!name) return;
    try {
      const g = await createGroup.mutateAsync(name);
      setNewGroupName("");
      setSelectedGroupId(g.id);
      toast.success(`Storage group "${name}" created`);
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const handleDeleteGroup = async (id: string) => {
    try {
      await deleteGroup.mutateAsync(id);
      if (selectedGroupId === id) setSelectedGroupId(null);
      toast.success("Storage group deleted");
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const handleAddMember = async () => {
    if (!addLocationId || !selectedGroupId) return;
    try {
      await addMember.mutateAsync({ storage_group_id: selectedGroupId, location_id: addLocationId });
      setAddLocationId("");
      toast.success("Location added to group");
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const handleAddZone = async () => {
    const name = newZoneName.trim();
    if (!name || !selectedGroupId) return;
    try {
      await createZone.mutateAsync({
        storage_group_id: selectedGroupId,
        name,
        sort_order: zones.length,
      });
      setNewZoneName("");
      toast.success(`Zone "${name}" created`);
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const selectedGroup = groups.find((g) => g.id === selectedGroupId);

  return (
    <div className="space-y-6">
      {/* Group list + create */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Warehouse className="h-4 w-4" />
            Shared Storage Groups
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Create storage groups to link locations that share physical storage. Stock counting can then be done by zone instead of per-shop.
          </p>

          <div className="flex gap-2">
            <Input
              placeholder="New group name (e.g. Aarhus Shared Storage)"
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleCreateGroup()}
              className="flex-1"
            />
            <Button onClick={handleCreateGroup} disabled={!newGroupName.trim() || createGroup.isPending} size="sm">
              <Plus className="h-4 w-4 mr-1" /> Create
            </Button>
          </div>

          {groupsLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : groups.length === 0 ? (
            <p className="text-sm text-muted-foreground">No storage groups yet.</p>
          ) : (
            <div className="space-y-2">
              {groups.map((g) => (
                <div
                  key={g.id}
                  className={`flex items-center justify-between p-3 rounded-lg border cursor-pointer transition-colors ${
                    selectedGroupId === g.id
                      ? "border-primary bg-primary/5"
                      : "hover:bg-muted/50"
                  }`}
                  onClick={() => setSelectedGroupId(g.id)}
                >
                  <div className="flex items-center gap-2">
                    <Warehouse className="h-4 w-4 text-muted-foreground" />
                    <span className="font-medium text-sm">{g.name}</span>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-destructive"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteGroup(g.id);
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Selected group detail */}
      {selectedGroup && (
        <div className="grid gap-6 md:grid-cols-2">
          {/* Member locations */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <MapPin className="h-4 w-4" />
                Locations in "{selectedGroup.name}"
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Locations in this group share physical storage and can count stock together.
              </p>

              {members.length > 0 && (
                <div className="space-y-2">
                  {members.map((m) => (
                    <div key={m.id} className="flex items-center justify-between p-2 rounded border">
                      <span className="text-sm">{m.locations?.name ?? m.location_id}</span>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-destructive"
                        onClick={() => removeMember.mutateAsync(m.id).then(() => toast.success("Removed"))}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}

              {availableLocations.length > 0 && (
                <div className="flex gap-2">
                  <Select value={addLocationId} onValueChange={setAddLocationId}>
                    <SelectTrigger className="flex-1">
                      <SelectValue placeholder="Add a location…" />
                    </SelectTrigger>
                    <SelectContent>
                      {availableLocations.map((l) => (
                        <SelectItem key={l.id} value={l.id}>
                          {l.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button onClick={handleAddMember} disabled={!addLocationId} size="sm">
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Storage zones */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Layers className="h-4 w-4" />
                Storage Zones
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Define physical storage areas within this group (e.g. Cage 1, Fridge, Freezer).
              </p>

              {zones.length > 0 && (
                <div className="space-y-2">
                  {zones.map((z) => (
                    <div key={z.id} className="flex items-center justify-between p-2 rounded border">
                      <div className="flex items-center gap-2">
                        <Badge variant="secondary" className="text-xs">{z.sort_order + 1}</Badge>
                        <span className="text-sm">{z.name}</span>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-destructive"
                        onClick={() => deleteZone.mutateAsync(z.id).then(() => toast.success("Zone deleted"))}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex gap-2">
                <Input
                  placeholder="New zone name"
                  value={newZoneName}
                  onChange={(e) => setNewZoneName(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleAddZone()}
                  className="flex-1"
                />
                <Button onClick={handleAddZone} disabled={!newZoneName.trim()} size="sm">
                  <Plus className="h-4 w-4 mr-1" /> Add
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
