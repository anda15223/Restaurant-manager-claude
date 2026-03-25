import { Calendar, ChevronLeft, ChevronRight, RefreshCw, LogOut, Building2, Users, User, Cloud, Moon, Sun, Warehouse, ChefHat } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { format, addDays, subDays, isToday } from "date-fns";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar as CalendarComponent } from "@/components/ui/calendar";
import { cn } from "@/lib/utils";
import { useNavigate } from "react-router-dom";
import { useTheme } from "@/hooks/useTheme";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface DashboardHeaderProps {
  location: string;
  locations: { id: string; name: string; shortName: string }[];
  onLocationChange: (location: string) => void;
  selectedDate: Date;
  onDateChange: (date: Date) => void;
}

export function DashboardHeader({ location, locations, onLocationChange, selectedDate, onDateChange }: DashboardHeaderProps) {
  const [isSyncing, setIsSyncing] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const queryClient = useQueryClient();
  const { signOut, user } = useAuth();
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();

  const formattedDate = format(selectedDate, "EEEE, MMMM d, yyyy");
  const isCurrentDay = isToday(selectedDate);

  const handleSync = async () => {
    setIsSyncing(true);
    try {
      // Sync full year to populate today, week, month, and year sales
      const { data, error } = await supabase.functions.invoke("sync-pos", {
        body: { mode: "year" },
      });

      if (error) {
        console.error("Sync error:", error);
        toast.error("Failed to sync POS data", {
          description: error.message,
        });
        return;
      }

      if (data?.success) {
        toast.success("POS data synced", {
          description: `Synced ${data.summary?.records_count || 0} records`,
        });
        // Invalidate all dashboard queries to refresh data
        queryClient.invalidateQueries({ queryKey: ["sales"] });
        queryClient.invalidateQueries({ queryKey: ["hourly-sales"] });
        queryClient.invalidateQueries({ queryKey: ["month-comparison"] });
      } else {
        toast.error("Sync failed", {
          description: data?.error || "Unknown error",
        });
      }
    } catch (err) {
      console.error("Sync exception:", err);
      toast.error("Failed to sync", {
        description: "Could not connect to sync service",
      });
    } finally {
      setIsSyncing(false);
    }
  };

  const goToPreviousDay = () => onDateChange(subDays(selectedDate, 1));
  const goToNextDay = () => onDateChange(addDays(selectedDate, 1));
  const goToToday = () => onDateChange(new Date());

  return (
    <header className="flex flex-col gap-3">
      {/* Row 1: Logo + Title */}
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-primary/70 shadow-lg">
          <span className="text-lg font-bold text-primary-foreground">R</span>
        </div>
        <div className="min-w-0">
          <h1 className="bg-gradient-to-r from-foreground via-foreground to-primary bg-clip-text text-xl font-black uppercase tracking-widest text-transparent sm:text-2xl">
            Restaurant Manager
          </h1>
          <p className="text-[10px] font-medium uppercase tracking-[0.3em] text-muted-foreground">
            Real-time analytics & operations
          </p>
        </div>
      </div>

      {/* Row 2: Location + Date + Utility icons — single line */}
      <div className="flex items-center gap-0.5">
      {/* Location */}
        <Building2 className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0 text-primary" />
        <Select value={location} onValueChange={onLocationChange}>
          <SelectTrigger className="h-7 sm:h-9 w-auto min-w-[80px] sm:min-w-[120px] max-w-[110px] sm:max-w-[180px] shrink-0 border-none bg-transparent px-1 sm:px-2 text-xs sm:text-sm hover:bg-muted/50">
            <SelectValue placeholder="Location" />
          </SelectTrigger>
          <SelectContent>
            {locations.map((loc) => (
              <SelectItem key={loc.id} value={loc.id}>
                {loc.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {/* Date nav */}
        <Button variant="ghost" size="icon" className="h-6 w-6 sm:h-8 sm:w-8 shrink-0" onClick={goToPreviousDay}>
          <ChevronLeft className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
        </Button>
        <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
          <PopoverTrigger asChild>
            <button className={cn(
              "flex shrink-0 items-center gap-0.5 sm:gap-1.5 rounded-md px-1 sm:px-2.5 py-0.5 sm:py-1.5 text-[11px] sm:text-sm transition-colors hover:text-foreground",
              isCurrentDay ? "text-muted-foreground" : "text-primary font-medium bg-primary/10"
            )}>
              <Calendar className="h-3 w-3 sm:h-4 sm:w-4" />
              <span className="whitespace-nowrap">{format(selectedDate, "EEE, MMM d")}</span>
            </button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0" align="start">
            <CalendarComponent
              mode="single"
              selected={selectedDate}
              onSelect={(date) => {
                if (date) {
                  onDateChange(date);
                  setCalendarOpen(false);
                }
              }}
              initialFocus
              className="pointer-events-auto"
            />
            <div className="border-t p-2">
              <Button variant="ghost" size="sm" className="w-full" onClick={() => { goToToday(); setCalendarOpen(false); }}>
                Go to Today
              </Button>
            </div>
          </PopoverContent>
        </Popover>
        <Button variant="ghost" size="icon" className="h-6 w-6 sm:h-8 sm:w-8 shrink-0" onClick={goToNextDay} disabled={selectedDate >= addDays(new Date(), 4)}>
          <ChevronRight className="h-3.5 w-3.5" />
        </Button>

        {/* Spacer pushes utility icons right */}
        <div className="flex-1 min-w-1" />

        {/* Utility icons — compact */}
        <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0 text-muted-foreground hover:text-foreground" onClick={toggleTheme} title={theme === "light" ? "Dark mode" : "Light mode"}>
          {theme === "light" ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
        </Button>
        <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0 text-muted-foreground hover:text-foreground" onClick={() => navigate("/profile")} title="Profile">
          <User className="h-3.5 w-3.5" />
        </Button>
        <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0 text-muted-foreground hover:text-foreground" onClick={() => { signOut(); toast.success("Signed out"); }} title={user?.email || "Sign out"}>
          <LogOut className="h-3.5 w-3.5" />
        </Button>
      </div>

      {/* Row 3: Navigation buttons */}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={() => navigate("/group")} className="gap-2">
          <Users className="h-4 w-4" />
          The Group
        </Button>
        <Button variant="outline" size="sm" onClick={() => navigate("/weather")} className="gap-2">
          <Cloud className="h-4 w-4" />
          Weather
        </Button>
        <Button variant="outline" size="sm" onClick={() => navigate(`/stock-manager?location=${encodeURIComponent(location)}`)} className="gap-2">
          <Warehouse className="h-4 w-4" />
          Stock Manager
        </Button>
        <Button variant="outline" size="sm" onClick={() => navigate(`/forecast?location=${encodeURIComponent(location)}`)} className="gap-2">
          <ChefHat className="h-4 w-4" />
          Forecast
        </Button>
        <Button variant="outline" size="sm" onClick={handleSync} disabled={isSyncing} className="gap-2">
          <RefreshCw className={`h-4 w-4 ${isSyncing ? "animate-spin" : ""}`} />
          {isSyncing ? "Syncing..." : "Sync POS"}
        </Button>
      </div>
    </header>
  );
}
