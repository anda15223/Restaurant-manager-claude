import { Clock, User } from "lucide-react";

export interface ScheduleEntry {
  name: string;
  role: string;
  startTime: string;
  endTime: string;
  isActive: boolean;
}

interface ScheduleCardProps {
  entries: ScheduleEntry[];
  currentTime?: string;
}

export function ScheduleCard({ entries, currentTime = "15:45" }: ScheduleCardProps) {
  return (
    <div className="rounded-xl border border-border/50 bg-card p-6 transition-all duration-300 hover:border-primary/30 hover:shadow-card-hover">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold text-foreground">Today's Schedule</h3>
          <p className="text-sm text-muted-foreground">Staff on shift</p>
        </div>
        <div className="flex items-center gap-2 rounded-full bg-primary/10 px-3 py-1.5">
          <Clock className="h-4 w-4 text-primary" />
          <span className="text-sm font-medium text-primary">{currentTime}</span>
        </div>
      </div>

      <div className="space-y-3">
        {entries.map((entry, index) => (
          <div
            key={`${entry.name}-${index}`}
            className={`group flex items-center gap-4 rounded-lg p-3 transition-all duration-200 ${
              entry.isActive 
                ? "bg-primary/10 border border-primary/20" 
                : "bg-muted/50 hover:bg-muted"
            }`}
          >
            {/* Avatar */}
            <div className={`flex h-10 w-10 items-center justify-center rounded-full ${
              entry.isActive ? "bg-primary text-primary-foreground" : "bg-secondary text-foreground"
            }`}>
              <User className="h-5 w-5" />
            </div>

            {/* Info */}
            <div className="flex-1 min-w-0">
              <p className="font-medium text-foreground truncate">{entry.name}</p>
              <p className="text-xs text-muted-foreground">{entry.role}</p>
            </div>

            {/* Time */}
            <div className="text-right shrink-0">
              <div className="flex items-center gap-1.5 text-sm">
                <span className={entry.isActive ? "text-primary font-medium" : "text-muted-foreground"}>
                  {entry.startTime}
                </span>
                <span className="text-muted-foreground">→</span>
                <span className={entry.isActive ? "text-primary font-medium" : "text-muted-foreground"}>
                  {entry.endTime}
                </span>
              </div>
              {entry.isActive && (
                <span className="text-xs text-primary">On shift</span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
