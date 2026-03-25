import { AlertTriangle } from "lucide-react";

interface DataErrorFallbackProps {
  message?: string;
}

export function DataErrorFallback({ message = "Using cached data" }: DataErrorFallbackProps) {
  return (
    <div className="flex items-center gap-2 text-xs text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 px-3 py-1.5 rounded-md">
      <AlertTriangle className="h-3 w-3" />
      <span>{message}</span>
    </div>
  );
}
