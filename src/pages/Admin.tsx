import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useIsSuperAdmin } from "@/hooks/useUserLocations";
import { UserLocationManager } from "@/components/admin/UserLocationManager";
import { LoginHistoryCard } from "@/components/admin/LoginHistoryCard";
import { CreateUserDialog } from "@/components/admin/CreateUserDialog";
import { AuditLogCard } from "@/components/admin/AuditLogCard";
import { DashboardCardSettingsManager } from "@/components/admin/DashboardCardSettingsManager";
import { ApiConfigManager } from "@/components/admin/ApiConfigManager";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { ArrowLeft, Shield, Loader2, MapPin, Clock, ScrollText, LayoutDashboard, Key } from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";


interface AdminSection {
  id: string;
  title: string;
  description: string;
  icon: React.ReactNode;
  superAdminOnly: boolean;
}

const SECTIONS: AdminSection[] = [
  {
    id: "users",
    title: "User Location Access",
    description: "Manage users, roles, and location assignments",
    icon: <MapPin className="h-6 w-6" />,
    superAdminOnly: true,
  },
  {
    id: "login-history",
    title: "Login Activity",
    description: "View recent login events and user sessions",
    icon: <Clock className="h-6 w-6" />,
    superAdminOnly: true,
  },
  {
    id: "audit-log",
    title: "Admin Audit Log",
    description: "Track administrative actions and changes",
    icon: <ScrollText className="h-6 w-6" />,
    superAdminOnly: true,
  },
  {
    id: "card-settings",
    title: "Dashboard Card Visibility",
    description: "Control which cards each user sees on their dashboard",
    icon: <LayoutDashboard className="h-6 w-6" />,
    superAdminOnly: true,
  },
  {
    id: "api-config",
    title: "API Configurations",
    description: "Manage OnlinePOS and Planday credentials per location",
    icon: <Key className="h-6 w-6" />,
    superAdminOnly: true,
  },
];

function SectionContent({ sectionId }: { sectionId: string }) {
  switch (sectionId) {
    case "users":
      return <UserLocationManager />;
    case "login-history":
      return <LoginHistoryCard />;
    case "audit-log":
      return <AuditLogCard />;
    case "card-settings":
      return <DashboardCardSettingsManager />;
    case "api-config":
      return <ApiConfigManager />;
    default:
      return null;
  }
}

export default function Admin() {
  const navigate = useNavigate();
  const { data: isSuperAdmin, isLoading } = useIsSuperAdmin();
  const [activeSection, setActiveSection] = useState<string | null>(null);

  useEffect(() => {
    if (!isLoading && !isSuperAdmin) {
      navigate("/");
    }
  }, [isSuperAdmin, isLoading, navigate]);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="fixed inset-0 bg-gradient-to-br from-primary/5 via-background to-background pointer-events-none" />
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!isSuperAdmin) {
    return null;
  }

  const visibleSections = SECTIONS.filter(
    (s) => !s.superAdminOnly || isSuperAdmin
  );

  const activeItem = SECTIONS.find((s) => s.id === activeSection);

  return (
    <div className="min-h-screen bg-background">
      <div className="fixed inset-0 bg-gradient-to-br from-primary/5 via-background to-background pointer-events-none" />

      <div className="relative z-10 mx-auto max-w-4xl px-4 py-6 sm:px-6 lg:px-8">
        {/* Header */}
        <header className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-4">
            <Button variant="ghost" size="icon" onClick={() => activeSection ? setActiveSection(null) : navigate("/")}>
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-primary/70 shadow-lg">
                <Shield className="h-5 w-5 text-primary-foreground" />
              </div>
              <div>
                <h1 className="text-xl font-bold">
                  {activeItem ? activeItem.title : "Admin Panel"}
                </h1>
                <p className="text-xs text-muted-foreground">
                  {activeItem ? activeItem.description : "Manage users and permissions"}
                </p>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {!activeSection && <CreateUserDialog />}
            <ThemeToggle />
          </div>
        </header>

        {/* Content */}
        {activeSection ? (
          <SectionContent sectionId={activeSection} />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {visibleSections.map((section) => (
              <Card
                key={section.id}
                className="group cursor-pointer p-5 transition-all hover:shadow-md hover:border-primary/30 hover:bg-primary/5"
                onClick={() => setActiveSection(section.id)}
              >
                <div className="flex items-start gap-4">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary group-hover:bg-primary/20 transition-colors">
                    {section.icon}
                  </div>
                  <div className="space-y-1">
                    <CardTitle className="text-sm font-semibold">{section.title}</CardTitle>
                    <CardDescription className="text-xs leading-relaxed">
                      {section.description}
                    </CardDescription>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
