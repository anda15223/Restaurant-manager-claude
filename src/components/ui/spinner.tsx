import { cn } from "@/lib/utils";
import { Loader2 } from "lucide-react";

interface SpinnerProps {
  className?: string;
  size?: "sm" | "md" | "lg";
}

const sizeClasses = {
  sm: "h-4 w-4",
  md: "h-6 w-6",
  lg: "h-8 w-8",
};

export function Spinner({ className, size = "md" }: SpinnerProps) {
  return (
    <Loader2 
      className={cn("animate-spin text-primary", sizeClasses[size], className)} 
    />
  );
}

interface CardSpinnerProps {
  className?: string;
  message?: string;
}

export function CardSpinner({ className, message = "Loading..." }: CardSpinnerProps) {
  return (
    <div className={cn(
      "flex flex-col items-center justify-center gap-3 rounded-xl border border-border/50 bg-card/50 p-8",
      className
    )}>
      <Spinner size="lg" />
      <p className="text-sm text-muted-foreground">{message}</p>
    </div>
  );
}
