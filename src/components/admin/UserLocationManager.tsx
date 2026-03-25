import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { useAllUsersWithLocations, useAddUserLocation, useRemoveUserLocation } from "@/hooks/useUserLocations";
import { useLocations } from "@/hooks/useLocations";
import { toast } from "sonner";
import { Loader2, UserCog, MapPin, X, Plus, Shield, Users, User, Trash2, ChevronDown, KeyRound, Copy, Check } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useQueryClient } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type AppRole = "admin" | "manager" | "staff" | "super_admin";

const ROLE_CONFIG = {
  admin: { label: "Admin", icon: Shield, className: "bg-primary/10 text-primary border-primary/30" },
  super_admin: { label: "Super Admin", icon: Shield, className: "bg-primary/10 text-primary border-primary/30" },
  manager: { label: "Manager", icon: Users, className: "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30" },
  staff: { label: "Staff", icon: User, className: "bg-muted text-muted-foreground border-border" },
} as const;

const ROLES: { id: AppRole; name: string; description: string }[] = [
  { id: "staff", name: "Staff", description: "View assigned locations only" },
  { id: "manager", name: "Manager", description: "Manage assigned locations" },
  { id: "admin", name: "Admin", description: "Full access to all locations" },
];

export function UserLocationManager() {
  const { data: LOCATIONS = [] } = useLocations();
  const { data: users, isLoading } = useAllUsersWithLocations();
  const addLocation = useAddUserLocation();
  const removeLocation = useRemoveUserLocation();
  const [selectedUser, setSelectedUser] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deletingUserId, setDeletingUserId] = useState<string | null>(null);
  const [updatingRoleUserId, setUpdatingRoleUserId] = useState<string | null>(null);
  const [resettingPasswordUserId, setResettingPasswordUserId] = useState<string | null>(null);
  const [tempPassword, setTempPassword] = useState<string | null>(null);
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false);
  const [copiedPassword, setCopiedPassword] = useState(false);
  const { user: currentUser } = useAuth();
  const queryClient = useQueryClient();

  const handleToggleLocation = async (userId: string, location: string, hasLocation: boolean) => {
    try {
      if (hasLocation) {
        await removeLocation.mutateAsync({ userId, location });
        toast.success(`Removed access to ${location}`);
      } else {
        await addLocation.mutateAsync({ userId, location });
        toast.success(`Granted access to ${location}`);
      }
    } catch (error: any) {
      toast.error("Failed to update access", {
        description: error.message,
      });
    }
  };

  const handleUpdateRole = async (userId: string, newRole: AppRole, displayName: string | null) => {
    setUpdatingRoleUserId(userId);
    try {
      const { data, error } = await supabase.functions.invoke("update-user-role", {
        body: { userId, newRole },
      });

      if (error) throw error;
      if (!data.success) throw new Error(data.error);

      toast.success("Role updated", {
        description: `${displayName || "User"} is now a ${ROLE_CONFIG[newRole].label}`,
      });

      queryClient.invalidateQueries({ queryKey: ["all-users-locations"] });
    } catch (error: any) {
      console.error("Update role error:", error);
      toast.error("Failed to update role", {
        description: error.message,
      });
    } finally {
      setUpdatingRoleUserId(null);
    }
  };

  const handleDeleteUser = async (userId: string, displayName: string | null) => {
    setDeletingUserId(userId);
    try {
      const { data, error } = await supabase.functions.invoke("delete-user", {
        body: { userId },
      });

      if (error) throw error;
      if (!data.success) throw new Error(data.error);

      toast.success("User deleted", {
        description: `${displayName || "User"} has been removed from the system`,
      });

      queryClient.invalidateQueries({ queryKey: ["all-users-locations"] });
    } catch (error: any) {
      console.error("Delete user error:", error);
      toast.error("Failed to delete user", {
        description: error.message,
      });
    } finally {
      setDeletingUserId(null);
    }
  };

  const handleResetPassword = async (userId: string, displayName: string | null) => {
    setResettingPasswordUserId(userId);
    try {
      const { data, error } = await supabase.functions.invoke("admin-reset-password", {
        body: { userId },
      });

      if (error) throw error;
      if (!data.success) throw new Error(data.error);

      setTempPassword(data.tempPassword);
      setPasswordDialogOpen(true);
      
      toast.success("Password reset", {
        description: `New temporary password generated for ${displayName || "user"}`,
      });
    } catch (error: any) {
      console.error("Reset password error:", error);
      toast.error("Failed to reset password", {
        description: error.message,
      });
    } finally {
      setResettingPasswordUserId(null);
    }
  };

  const handleCopyPassword = async () => {
    if (tempPassword) {
      await navigator.clipboard.writeText(tempPassword);
      setCopiedPassword(true);
      toast.success("Password copied to clipboard");
      setTimeout(() => setCopiedPassword(false), 2000);
    }
  };

  if (isLoading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </CardContent>
      </Card>
    );
  }

  const selectedUserData = users?.find((u) => u.user_id === selectedUser);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <UserCog className="h-5 w-5" />
          User Location Access
        </CardTitle>
        <CardDescription>
          Manage which locations each user can access. Users without assigned locations won't see any data.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {!users || users.length === 0 ? (
          <p className="text-sm text-muted-foreground">No users found.</p>
        ) : (
          <div className="space-y-4">
            {users.map((user) => {
              const role = user.role || "staff";
              const roleConfig = ROLE_CONFIG[role];
              const RoleIcon = roleConfig.icon;
              const isCurrentUser = user.user_id === currentUser?.id;
              const isDeleting = deletingUserId === user.user_id;
              const isUpdatingRole = updatingRoleUserId === user.user_id;
              const isResettingPassword = resettingPasswordUserId === user.user_id;

              return (
                <div
                  key={user.user_id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-lg border border-border/50 bg-muted/30"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <p className="font-medium text-foreground">
                        {user.display_name || "Unnamed User"}
                        {isCurrentUser && (
                          <span className="ml-2 text-xs text-muted-foreground">(you)</span>
                        )}
                      </p>
                      
                      {/* Role Dropdown */}
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button
                            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors hover:opacity-80 ${roleConfig.className}`}
                            disabled={isUpdatingRole}
                          >
                            {isUpdatingRole ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <RoleIcon className="h-3 w-3" />
                            )}
                            {roleConfig.label}
                            <ChevronDown className="h-3 w-3" />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start">
                          {ROLES.map((r) => {
                            const Icon = ROLE_CONFIG[r.id].icon;
                            const isSelected = role === r.id;
                            const isDisabled = isCurrentUser && r.id !== "admin"; // Can't demote yourself
                            
                            return (
                              <DropdownMenuItem
                                key={r.id}
                                onClick={() => {
                                  if (!isSelected && !isDisabled) {
                                    handleUpdateRole(user.user_id, r.id, user.display_name);
                                  }
                                }}
                                disabled={isDisabled}
                                className={`gap-2 ${isSelected ? "bg-accent" : ""}`}
                              >
                                <Icon className="h-4 w-4" />
                                <div className="flex flex-col">
                                  <span className="font-medium">{r.name}</span>
                                  <span className="text-xs text-muted-foreground">{r.description}</span>
                                </div>
                                {isSelected && <span className="ml-auto text-xs">✓</span>}
                              </DropdownMenuItem>
                            );
                          })}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {user.email || <span className="font-mono">{user.user_id.slice(0, 8)}...</span>}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {(role === "admin" || role === "super_admin") ? (
                      <span className="text-sm text-muted-foreground italic">All locations (Admin)</span>
                    ) : user.locations.length === 0 ? (
                      <span className="text-sm text-muted-foreground italic">No locations assigned</span>
                    ) : (
                      user.locations.map((loc) => (
                        <Badge key={loc} variant="secondary" className="gap-1">
                          <MapPin className="h-3 w-3" />
                          {LOCATIONS.find((l) => l.id === loc)?.shortName || loc}
                          <button
                            onClick={() => handleToggleLocation(user.user_id, loc, true)}
                            className="ml-1 hover:text-destructive transition-colors"
                            disabled={removeLocation.isPending}
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </Badge>
                      ))
                    )}

                    {role !== "admin" && role !== "super_admin" && (
                      <Dialog open={dialogOpen && selectedUser === user.user_id} onOpenChange={(open) => {
                        setDialogOpen(open);
                        if (!open) setSelectedUser(null);
                      }}>
                        <DialogTrigger asChild>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setSelectedUser(user.user_id);
                              setDialogOpen(true);
                            }}
                            className="gap-1"
                          >
                            <Plus className="h-3 w-3" />
                            Add
                          </Button>
                        </DialogTrigger>
                        <DialogContent>
                          <DialogHeader>
                            <DialogTitle>Assign Locations</DialogTitle>
                            <DialogDescription>
                              Select which locations {selectedUserData?.display_name || "this user"} can access.
                            </DialogDescription>
                          </DialogHeader>
                          <div className="space-y-3 py-4">
                            {LOCATIONS.map((loc) => {
                              const hasAccess = selectedUserData?.locations.includes(loc.id) || false;
                              return (
                                <div
                                  key={loc.id}
                                  className="flex items-center space-x-3 p-3 rounded-lg border hover:bg-muted/50 transition-colors"
                                >
                                  <Checkbox
                                    id={loc.id}
                                    checked={hasAccess}
                                    onCheckedChange={() => {
                                      handleToggleLocation(
                                        user.user_id,
                                        loc.id,
                                        hasAccess
                                      );
                                    }}
                                    disabled={addLocation.isPending || removeLocation.isPending}
                                  />
                                  <label
                                    htmlFor={loc.id}
                                    className="flex-1 cursor-pointer text-sm font-medium"
                                  >
                                    {loc.name}
                                  </label>
                                  {hasAccess && (
                                    <Badge variant="outline" className="text-xs">
                                      Active
                                    </Badge>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </DialogContent>
                      </Dialog>
                    )}

                    {/* Reset Password Button */}
                    {!isCurrentUser && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleResetPassword(user.user_id, user.display_name)}
                        disabled={isResettingPassword}
                        className="text-muted-foreground hover:text-foreground"
                        title="Reset password"
                      >
                        {isResettingPassword ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <KeyRound className="h-4 w-4" />
                        )}
                      </Button>
                    )}

                    {/* Delete User Button */}
                    {!isCurrentUser && (
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-destructive hover:text-destructive hover:bg-destructive/10"
                            disabled={isDeleting}
                          >
                            {isDeleting ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Trash2 className="h-4 w-4" />
                            )}
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Delete User</AlertDialogTitle>
                            <AlertDialogDescription>
                              Are you sure you want to delete <strong>{user.display_name || "this user"}</strong>? 
                              This will permanently remove their account, profile, and all location assignments. 
                              This action cannot be undone.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                            <AlertDialogAction
                              onClick={() => handleDeleteUser(user.user_id, user.display_name)}
                              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                            >
                              Delete User
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>

      {/* Temporary Password Dialog */}
      <Dialog open={passwordDialogOpen} onOpenChange={(open) => {
        setPasswordDialogOpen(open);
        if (!open) {
          setTempPassword(null);
          setCopiedPassword(false);
        }
      }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <KeyRound className="h-5 w-5" />
              Password Reset Complete
            </DialogTitle>
            <DialogDescription>
              A new temporary password has been generated. Share this with the user securely.
              They should change it after logging in.
            </DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <div className="flex items-center gap-2">
              <div className="flex-1 p-3 bg-muted rounded-lg font-mono text-lg tracking-wider text-center">
                {tempPassword}
              </div>
              <Button
                variant="outline"
                size="icon"
                onClick={handleCopyPassword}
                className="shrink-0"
              >
                {copiedPassword ? (
                  <Check className="h-4 w-4 text-primary" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground mt-3">
              Click the copy button to copy the password to your clipboard.
            </p>
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
