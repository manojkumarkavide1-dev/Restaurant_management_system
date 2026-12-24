import { Link, Outlet, useNavigate } from "react-router-dom";
import { ChefHat, ExternalLink, LogOut, Truck } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { BrandLogo } from "@/components/shared/BrandLogo";
import { NotificationBell } from "@/components/shared/NotificationBell";
import { Button } from "@/components/ui/button";

export function KitchenLayout() {
  const { profile, hasAnyRole, signOut } = useAuth();
  const navigate = useNavigate();

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-50">
      <header className="flex h-16 items-center justify-between border-b border-slate-800 bg-slate-900 px-4 lg:px-6">
        <div className="flex items-center gap-3">
          <ChefHat className="h-6 w-6 text-amber-400" />
          <span className="text-lg font-bold">Kitchen Display System</span>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="hidden text-slate-300 sm:inline">{profile?.full_name}</span>
          {hasAnyRole(["super_admin", "admin"]) && (
            <Button size="sm" variant="secondary" onClick={() => navigate("/admin")}>
              Admin Panel
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            className="text-slate-200 hover:bg-slate-800"
            onClick={async () => {
              await signOut();
              navigate("/login");
            }}
          >
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </header>
      <main className="flex-1 p-4 lg:p-6">
        <Outlet />
      </main>
    </div>
  );
}

export function AgentLayout() {
  const { profile, signOut } = useAuth();
  const navigate = useNavigate();

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b bg-card px-4">
        <Link to="/agent" className="flex items-center gap-2">
          <BrandLogo size="sm" />
          <span className="hidden rounded-full bg-accent px-2.5 py-0.5 text-xs font-semibold text-accent-foreground sm:inline-flex items-center gap-1">
            <Truck className="h-3.5 w-3.5" /> Delivery Partner
          </span>
        </Link>
        <div className="flex items-center gap-2">
          <NotificationBell />
          <span className="hidden text-xs font-medium sm:inline">{profile?.full_name}</span>
          <Button size="sm" variant="ghost" onClick={() => navigate("/")}>
            <ExternalLink className="h-4 w-4" />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={async () => {
              await signOut();
              navigate("/login");
            }}
          >
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </header>
      <main className="container flex-1 py-6">
        <Outlet />
      </main>
    </div>
  );
}
