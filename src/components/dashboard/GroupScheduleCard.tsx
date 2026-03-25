import { Clock, User, MapPin } from "lucide-react";

export interface GroupScheduleEntry {
  name: string;
  role: string;
  startTime: string;
  endTime: string;
  isActive: boolean;
  location: string;
}

interface GroupScheduleCardProps {
  entries: GroupScheduleEntry[];
  currentTime?: string;
}

export function GroupScheduleCard({ entries, currentTime = "15:45" }: GroupScheduleCardProps) {
  // Group entries by location
  const groupedEntries = entries.reduce((acc, entry) => {
    if (!acc[entry.location]) {
      acc[entry.location] = [];
    }
    acc[entry.location].push(entry);
    return acc;
  }, {} as Record<string, GroupScheduleEntry[]>);

  const totalStaff = entries.length;
  const activeStaff = entries.filter(e => e.isActive).length;

  return (
    <div className="rounded-xl border border-border/50 bg-card p-6 transition-all duration-300 hover:border-primary/30 hover:shadow-card-hover">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold text-foreground">Group Schedule</h3>
          <p className="text-sm text-muted-foreground">
            {totalStaff} staff scheduled · {activeStaff} on shift
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-full bg-primary/10 px-3 py-1.5">
          <Clock className="h-4 w-4 text-primary" />
          <span className="text-sm font-medium text-primary">{currentTime}</span>
        </div>
      </div>

      <div className="space-y-6 max-h-[400px] overflow-y-auto pr-2">
        {Object.entries(groupedEntries).map(([location, locationEntries]) => (
          <div key={location}>
            {/* Location header */}
            <div className="flex items-center gap-2 mb-3">
              <MapPin className="h-4 w-4 text-primary" />
              <span className="text-sm font-semibold text-foreground">{location}</span>
              <span className="text-xs text-muted-foreground">({locationEntries.length} staff)</span>
            </div>
            
            {/* Staff entries */}
            <div className="space-y-2 ml-6">
              {locationEntries.map((entry, index) => (
                <div
                  key={`${entry.name}-${index}`}
                  className={`group flex items-center gap-3 rounded-lg p-2.5 transition-all duration-200 ${
                    entry.isActive 
                      ? "bg-primary/10 border border-primary/20" 
                      : "bg-muted/50 hover:bg-muted"
                  }`}
                >
                  {/* Avatar */}
                  <div className={`flex h-8 w-8 items-center justify-center rounded-full ${
                    entry.isActive ? "bg-primary text-primary-foreground" : "bg-secondary text-foreground"
                  }`}>
                    <User className="h-4 w-4" />
                  </div>

                  {/* Info */}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-foreground truncate">{entry.name}</p>
                    <p className="text-xs text-muted-foreground">{entry.role}</p>
                  </div>

                  {/* Time */}
                  <div className="text-right">
                    <div className="flex items-center gap-1 text-xs">
                      <span className={entry.isActive ? "text-primary font-medium" : "text-muted-foreground"}>
                        {entry.startTime}
                      </span>
                      <span className="text-muted-foreground">→</span>
                      <span className={entry.isActive ? "text-primary font-medium" : "text-muted-foreground"}>
                        {entry.endTime}
                      </span>
                    </div>
                    {entry.isActive && (
                      <span className="text-[10px] text-primary">On shift</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
        
        {entries.length === 0 && (
          <div className="text-center py-8 text-muted-foreground">
            No staff scheduled for today
          </div>
        )}
      </div>
    </div>
  );
}
