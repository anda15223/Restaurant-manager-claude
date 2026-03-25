import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { supabase } from "@/integrations/supabase/client";
import { useLocations } from "@/hooks/useLocations";
import { toast } from "sonner";
import { Loader2, UserPlus, MapPin, Check, Shield, Users, User } from "lucide-react";
import { z } from "zod";
import { cn } from "@/lib/utils";

type AppRole = "admin" | "manager" | "staff";

const ROLES: { id: AppRole; name: string; description: string; icon: React.ReactNode }[] = [
  { id: "staff", name: "Staff", description: "View assigned locations only", icon: <User className="h-4 w-4" /> },
  { id: "manager", name: "Manager", description: "Manage assigned locations", icon: <Users className="h-4 w-4" /> },
  { id: "admin", name: "Admin", description: "Full access to all locations", icon: <Shield className="h-4 w-4" /> },
];

const emailSchema = z.string().email("Please enter a valid email address");
const passwordSchema = z.string().min(6, "Password must be at least 6 characters");

interface CreateUserDialogProps {
  trigger?: React.ReactNode;
}

export function CreateUserDialog({ trigger }: CreateUserDialogProps) {
  const { data: LOCATIONS = [] } = useLocations();
  const [open, setOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [selectedLocations, setSelectedLocations] = useState<string[]>([]);
  const [selectedRole, setSelectedRole] = useState<AppRole>("staff");

  const handleLocationToggle = (locationId: string) => {
    setSelectedLocations((prev) =>
      prev.includes(locationId)
        ? prev.filter((l) => l !== locationId)
        : [...prev, locationId]
    );
  };

  const resetForm = () => {
    setEmail("");
    setPassword("");
    setDisplayName("");
    setSelectedLocations([]);
    setSelectedRole("staff");
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();

    // Validate inputs
    try {
      emailSchema.parse(email);
      passwordSchema.parse(password);
    } catch (err) {
      if (err instanceof z.ZodError) {
        toast.error(err.errors[0].message);
        return;
      }
    }

    // Only require locations for non-admin users
    if (selectedRole !== "admin" && selectedLocations.length === 0) {
      toast.error("Please select at least one location");
      return;
    }

    setIsSubmitting(true);

    try {
      // Call edge function to create user (uses service role for proper permissions)
      const { data, error } = await supabase.functions.invoke("create-user", {
        body: {
          email,
          password,
          displayName: displayName || null,
          locations: selectedLocations,
          role: selectedRole,
        },
      });

      if (error) {
        throw error;
      }

      if (!data.success) {
        throw new Error(data.error || "Failed to create user");
      }

      toast.success("User created successfully!", {
        description: `${email} can now access ${data.locations} location(s)`,
      });

      resetForm();
      setOpen(false);
    } catch (error: any) {
      console.error("Create user error:", error);
      if (error.message?.includes("already registered") || error.message?.includes("already been registered")) {
        toast.error("This email is already registered");
      } else {
        toast.error("Failed to create user", {
          description: error.message,
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger || (
          <Button variant="outline" className="gap-2">
            <UserPlus className="h-4 w-4" />
            Create User
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UserPlus className="h-5 w-5" />
            Create New User
          </DialogTitle>
          <DialogDescription>
            Create a new user account and assign them access to specific locations.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleCreateUser} className="space-y-4 py-4">
          {/* Display Name */}
          <div className="space-y-2">
            <Label htmlFor="display-name">Display Name</Label>
            <Input
              id="display-name"
              type="text"
              placeholder="John Doe"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              autoComplete="name"
            />
          </div>

          {/* Email */}
          <div className="space-y-2">
            <Label htmlFor="email">Email *</Label>
            <Input
              id="email"
              type="email"
              placeholder="employee@thefishproject.dk"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
            />
          </div>

          {/* Password */}
          <div className="space-y-2">
            <Label htmlFor="password">Password *</Label>
            <Input
              id="password"
              type="password"
              placeholder="Minimum 6 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="new-password"
            />
          </div>

          {/* Role Selection */}
          <div className="space-y-3">
            <Label>Assign Role *</Label>
            <RadioGroup
              value={selectedRole}
              onValueChange={(value) => setSelectedRole(value as AppRole)}
              className="space-y-2"
            >
              {ROLES.map((role) => (
                <label
                  key={role.id}
                  className={cn(
                    "flex items-center space-x-3 p-3 rounded-lg border cursor-pointer transition-colors",
                    selectedRole === role.id
                      ? "border-primary bg-primary/10"
                      : "hover:bg-muted/50"
                  )}
                >
                  <RadioGroupItem value={role.id} />
                  <div className="flex items-center gap-2 flex-1">
                    {role.icon}
                    <div>
                      <p className="text-sm font-medium">{role.name}</p>
                      <p className="text-xs text-muted-foreground">{role.description}</p>
                    </div>
                  </div>
                </label>
              ))}
            </RadioGroup>
          </div>

          {/* Location Selection */}
          <div className="space-y-3">
            <Label>Assign Locations {selectedRole !== "admin" && "*"}</Label>
            {selectedRole === "admin" ? (
              <p className="text-sm text-muted-foreground">
                Admins have access to all locations automatically.
              </p>
            ) : (
              <>
                <div className="space-y-2">
                  {LOCATIONS.map((loc) => {
                    const isSelected = selectedLocations.includes(loc.id);
                    return (
                      <button
                        key={loc.id}
                        type="button"
                        className={cn(
                          "flex w-full items-center space-x-3 p-3 rounded-lg border transition-colors text-left",
                          isSelected 
                            ? "border-primary bg-primary/10" 
                            : "hover:bg-muted/50"
                        )}
                        onClick={() => handleLocationToggle(loc.id)}
                      >
                        <div className={cn(
                          "flex h-5 w-5 items-center justify-center rounded border",
                          isSelected 
                            ? "bg-primary border-primary text-primary-foreground" 
                            : "border-input"
                        )}>
                          {isSelected && <Check className="h-3 w-3" />}
                        </div>
                        <span className="flex-1 text-sm font-medium">
                          {loc.name}
                        </span>
                        {isSelected && (
                          <Badge variant="secondary" className="gap-1">
                            <MapPin className="h-3 w-3" />
                            Selected
                          </Badge>
                        )}
                      </button>
                    );
                  })}
                </div>
                {selectedLocations.length > 0 && (
                  <p className="text-xs text-muted-foreground">
                    {selectedLocations.length} location(s) selected
                  </p>
                )}
              </>
            )}
          </div>

          {/* Submit Button */}
          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {isSubmitting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Creating User...
              </>
            ) : (
              <>
                <UserPlus className="mr-2 h-4 w-4" />
                Create User
              </>
            )}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
