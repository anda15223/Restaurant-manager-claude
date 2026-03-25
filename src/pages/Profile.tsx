import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useIsSuperAdmin } from "@/hooks/useUserLocations";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChangePasswordDialog } from "@/components/ChangePasswordDialog";
import { ThemeToggle } from "@/components/ThemeToggle";
import { 
  ArrowLeft, 
  KeyRound, 
  FileText, 
  Eye, 
  Bell, 
  Shield,
  User,
  Settings,
  ChevronRight
} from "lucide-react";

const Profile = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { data: isSuperAdmin } = useIsSuperAdmin();
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false);

  const menuItems = [
    {
      id: "password",
      title: "Change Password",
      description: "Update your account password",
      icon: KeyRound,
      action: () => setPasswordDialogOpen(true),
      available: true,
    },
    {
      id: "reports",
      title: "My Reports",
      description: "View and download your reports",
      icon: FileText,
      action: () => {},
      available: false,
      comingSoon: true,
    },
    {
      id: "views",
      title: "Saved Views",
      description: "Manage your custom dashboard views",
      icon: Eye,
      action: () => {},
      available: false,
      comingSoon: true,
    },
    {
      id: "notifications",
      title: "Notifications",
      description: "Configure your notification preferences",
      icon: Bell,
      action: () => {},
      available: false,
      comingSoon: true,
    },
  ];

  return (
    <div className="min-h-screen bg-background">
      {/* Background gradient */}
      <div className="fixed inset-0 bg-gradient-to-br from-primary/5 via-background to-background pointer-events-none" />
      
      <div className="relative z-10 mx-auto max-w-2xl px-4 py-6 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-4">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => navigate("/")}
              className="h-9 w-9"
            >
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <div>
              <h1 className="text-2xl font-bold text-foreground">Profile & Settings</h1>
              <p className="text-sm text-muted-foreground">
                Manage your account and preferences
              </p>
            </div>
          </div>
          <ThemeToggle />
        </div>

        {/* User Info Card */}
        <Card className="mb-6">
          <CardHeader className="pb-4">
            <div className="flex items-center gap-4">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-primary/10">
                <User className="h-7 w-7 text-primary" />
              </div>
              <div className="flex-1">
                <CardTitle className="text-lg">
                  {user?.user_metadata?.display_name || user?.email?.split("@")[0] || "User"}
                </CardTitle>
                <CardDescription>{user?.email}</CardDescription>
              </div>
              {isSuperAdmin && (
                <div className="flex items-center gap-1.5 px-2.5 py-1 bg-primary/10 rounded-full">
                  <Shield className="h-3.5 w-3.5 text-primary" />
                  <span className="text-xs font-medium text-primary">Super Admin</span>
                </div>
              )}
            </div>
          </CardHeader>
        </Card>

        {/* Settings Menu */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Settings className="h-5 w-5 text-muted-foreground" />
              <CardTitle className="text-base">Account Settings</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y divide-border">
              {menuItems.map((item) => (
                <button
                  key={item.id}
                  onClick={item.action}
                  disabled={!item.available}
                  className={`w-full flex items-center gap-4 p-4 text-left transition-colors ${
                    item.available 
                      ? "hover:bg-muted/50 cursor-pointer" 
                      : "opacity-50 cursor-not-allowed"
                  }`}
                >
                  <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${
                    item.available ? "bg-primary/10" : "bg-muted"
                  }`}>
                    <item.icon className={`h-5 w-5 ${
                      item.available ? "text-primary" : "text-muted-foreground"
                    }`} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-foreground">{item.title}</span>
                      {item.comingSoon && (
                        <span className="text-[10px] font-medium px-1.5 py-0.5 bg-muted rounded text-muted-foreground">
                          COMING SOON
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-muted-foreground truncate">
                      {item.description}
                    </p>
                  </div>
                  {item.available && (
                    <ChevronRight className="h-5 w-5 text-muted-foreground" />
                  )}
                </button>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Admin Quick Access */}
        {isSuperAdmin && (
          <Card className="mt-6">
            <CardHeader>
              <div className="flex items-center gap-2">
                <Shield className="h-5 w-5 text-muted-foreground" />
                <CardTitle className="text-base">Administration</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <button
                onClick={() => navigate("/admin")}
                className="w-full flex items-center gap-4 p-4 text-left transition-colors hover:bg-muted/50"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
                  <Shield className="h-5 w-5 text-primary" />
                </div>
                <div className="flex-1">
                  <span className="font-medium text-foreground">Admin Panel</span>
                  <p className="text-sm text-muted-foreground">
                    Manage users, roles, and system settings
                  </p>
                </div>
                <ChevronRight className="h-5 w-5 text-muted-foreground" />
              </button>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Password Change Dialog */}
      <ChangePasswordDialog 
        open={passwordDialogOpen} 
        onOpenChange={setPasswordDialogOpen} 
      />
    </div>
  );
};

export default Profile;