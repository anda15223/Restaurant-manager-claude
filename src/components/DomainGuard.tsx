import { ReactNode } from "react";

const ALLOWED_PRODUCTION_DOMAIN = "app.thefishproject.dk";

interface DomainGuardProps {
  children: ReactNode;
}

export const DomainGuard = ({ children }: DomainGuardProps) => {
  const hostname = window.location.hostname;
  
  // Allow in development mode (Vite sets this)
  const isDevelopment = import.meta.env.DEV;
  
  // Allow if on the production domain
  const isProductionDomain = hostname === ALLOWED_PRODUCTION_DOMAIN;
  
  // Allow Lovable preview/staging domains
  const isLovableDomain = hostname.includes("lovable");
  
  // Allow localhost
  const isLocalhost = hostname === "localhost" || hostname === "127.0.0.1";
  
  const isAllowed = isDevelopment || isProductionDomain || isLovableDomain || isLocalhost;

  if (!isAllowed) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center p-8">
          <h1 className="text-2xl font-bold text-foreground mb-4">Access Denied</h1>
          <p className="text-muted-foreground">
            This application is only accessible from app.thefishproject.dk
          </p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
};
