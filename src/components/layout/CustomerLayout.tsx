import React from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  ChefHat,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Phone,
  ShoppingBag,
  Store,
  Truck,
  User,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useBranding } from "@/context/BrandingContext";
import { useCart } from "@/context/CartContext";
import { BrandLogo } from "@/components/shared/BrandLogo";
import { NotificationBell } from "@/components/shared/NotificationBell";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { isSupabaseConfigured } from "@/services/supabase";

export function CustomerLayout({
  onOpenCart,
}: {
  onOpenCart?: () => void;
}) {
  const { settings } = useBranding();
  const { user, profile, roles, isStaff, hasAnyRole, demoLoginAs, signOut } = useAuth();
  const { itemCount } = useCart();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = React.useState(false);

  const canAdmin = hasAnyRole(["super_admin", "admin", "cashier"]);
  const canKitchen = hasAnyRole(["super_admin", "admin", "kitchen_staff"]);
  const canAgent = hasAnyRole(["super_admin", "admin", "delivery_agent"]);

  return (
    <div className="flex min-h-screen flex-col bg-background">
      {!isSupabaseConfigured && isStaff && (
        <div className="flex flex-wrap items-center justify-center gap-2 bg-amber-600 px-4 py-1.5 text-center text-xs font-medium text-white">
          <span>
            Interactive Preview Mode (no Supabase/Razorpay needed) — Active role:{" "}
            <strong className="uppercase">{roles[0]?.replace(/_/g, " ") || "guest"}</strong>
          </span>
          <div className="flex flex-wrap items-center gap-1">
            {(["customer", "super_admin", "cashier", "kitchen_staff", "delivery_agent"] as const).map(
              (r) => (
                <button
                  key={r}
                  onClick={() => {
                    demoLoginAs(r);
                    if (r === "super_admin") navigate("/admin");
                    else if (r === "cashier") navigate("/admin/pos");
                    else if (r === "kitchen_staff") navigate("/kitchen");
                    else if (r === "delivery_agent") navigate("/agent");
                    else navigate("/");
                  }}
                  className="rounded bg-black/25 px-2 py-0.5 text-[11px] font-semibold hover:bg-black/40 capitalize"
                >
                  {r.replace(/_/g, " ")}
                </button>
              ),
            )}
          </div>
        </div>
      )}

      <header className="sticky top-0 z-40 border-b bg-card/95 backdrop-blur">
        <div className="container flex h-16 items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Link to="/" className="shrink-0">
              <BrandLogo size="sm" />
            </Link>
            <Badge
              variant={settings.is_open ? "success" : "destructive"}
              className="hidden whitespace-nowrap shrink-0 xl:inline-flex"
            >
              {settings.is_open ? `Open • ${settings.opening_time}–${settings.closing_time}` : "Closed Now"}
            </Badge>
          </div>

          <nav className="hidden items-center gap-4 text-sm font-medium lg:flex">
            <NavLink to="/" className={({ isActive }) => (isActive ? "text-primary font-semibold whitespace-nowrap" : "text-muted-foreground hover:text-foreground whitespace-nowrap")}>
              Home
            </NavLink>
            <NavLink to="/menu" className={({ isActive }) => (isActive ? "text-primary font-semibold whitespace-nowrap" : "text-muted-foreground hover:text-foreground whitespace-nowrap")}>
              Menu
            </NavLink>
            {user && (
              <>
                <NavLink to="/orders" className={({ isActive }) => (isActive ? "text-primary font-semibold whitespace-nowrap" : "text-muted-foreground hover:text-foreground whitespace-nowrap")}>
                  My Orders
                </NavLink>
                <NavLink to="/dashboard" className={({ isActive }) => (isActive ? "text-primary font-semibold whitespace-nowrap" : "text-muted-foreground hover:text-foreground whitespace-nowrap")}>
                  Dashboard
                </NavLink>
              </>
            )}
            {canAdmin && (
              <Link to="/admin" className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-accent px-2.5 py-1 text-xs font-semibold text-accent-foreground">
                <LayoutDashboard className="h-3.5 w-3.5" /> Admin
              </Link>
            )}
            {canKitchen && (
              <Link to="/kitchen" className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-secondary px-2.5 py-1 text-xs font-semibold">
                <ChefHat className="h-3.5 w-3.5" /> Kitchen
              </Link>
            )}
            {canAgent && (
              <Link to="/agent" className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-secondary px-2.5 py-1 text-xs font-semibold">
                <Truck className="h-3.5 w-3.5" /> Delivery
              </Link>
            )}
          </nav>

          <div className="flex items-center gap-2">
            <NotificationBell />

            <Button
              variant="outline"
              size="sm"
              className="relative gap-2"
              onClick={() => (onOpenCart ? onOpenCart() : navigate("/checkout"))}
            >
              <ShoppingBag className="h-4 w-4 text-primary" />
              <span className="hidden sm:inline">Cart</span>
              {itemCount > 0 && (
                <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-bold text-primary-foreground">
                  {itemCount}
                </span>
              )}
            </Button>

            {user ? (
              <div className="hidden items-center gap-2 sm:flex">
                <Button variant="ghost" size="sm" onClick={() => navigate("/dashboard")} className="gap-1.5">
                  <User className="h-4 w-4" />
                  <span className="max-w-[110px] truncate">{profile?.full_name || "Account"}</span>
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  title="Sign Out"
                  onClick={async () => {
                    await signOut();
                    navigate("/");
                  }}
                >
                  <LogOut className="h-4 w-4" />
                </Button>
              </div>
            ) : (
              <div className="hidden items-center gap-2 sm:flex">
                <Button variant="ghost" size="sm" onClick={() => navigate("/login")}>
                  Login
                </Button>
                <Button size="sm" onClick={() => navigate("/register")}>
                  Sign Up
                </Button>
              </div>
            )}

            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              onClick={() => setMobileOpen((o) => !o)}
              aria-label="Toggle Menu"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </Button>
          </div>
        </div>

        {mobileOpen && (
          <div className="border-t bg-card px-4 py-3 lg:hidden">
            <div className="flex flex-col gap-2 text-sm">
              <Link to="/" onClick={() => setMobileOpen(false)} className="py-1.5 font-medium">Home</Link>
              <Link to="/menu" onClick={() => setMobileOpen(false)} className="py-1.5 font-medium">Menu</Link>
              {user ? (
                <>
                  <Link to="/orders" onClick={() => setMobileOpen(false)} className="py-1.5 font-medium">My Orders</Link>
                  <Link to="/dashboard" onClick={() => setMobileOpen(false)} className="py-1.5 font-medium">Account Dashboard</Link>
                  {canAdmin && <Link to="/admin" onClick={() => setMobileOpen(false)} className="py-1.5 font-medium text-primary">Admin Dashboard</Link>}
                  {canKitchen && <Link to="/kitchen" onClick={() => setMobileOpen(false)} className="py-1.5 font-medium">Kitchen Display</Link>}
                  {canAgent && <Link to="/agent" onClick={() => setMobileOpen(false)} className="py-1.5 font-medium">Delivery Portal</Link>}
                  <button
                    onClick={async () => {
                      await signOut();
                      setMobileOpen(false);
                      navigate("/");
                    }}
                    className="py-1.5 text-left font-medium text-destructive"
                  >
                    Sign Out
                  </button>
                </>
              ) : (
                <div className="flex gap-2 pt-2">
                  <Button variant="outline" className="flex-1" onClick={() => { setMobileOpen(false); navigate("/login"); }}>Login</Button>
                  <Button className="flex-1" onClick={() => { setMobileOpen(false); navigate("/register"); }}>Sign Up</Button>
                </div>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t bg-card py-10 text-sm text-muted-foreground">
        <div className="container grid gap-8 md:grid-cols-3">
          <div>
            <BrandLogo size="sm" showTagline />
            <p className="mt-3 text-xs leading-relaxed">{settings.description}</p>
          </div>
          <div className="space-y-2">
            <div className="font-semibold text-foreground">Contact &amp; Location</div>
            <p className="flex items-start gap-2 text-xs">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <span>{settings.address}</span>
            </p>
            <p className="flex items-center gap-2 text-xs">
              <Phone className="h-4 w-4 shrink-0 text-primary" />
              <span>{settings.contact_number} • {settings.email}</span>
            </p>
          </div>
          <div className="space-y-2">
            <div className="font-semibold text-foreground">Opening Hours &amp; Quick Links</div>
            <p className="text-xs">Daily: {settings.opening_time} – {settings.closing_time}</p>
            <div className="flex flex-wrap gap-3 pt-1 text-xs font-medium">
              <Link to="/menu" className="hover:text-primary inline-flex items-center gap-1"><Store className="h-3.5 w-3.5" /> Order Online</Link>
              <Link to="/orders" className="hover:text-primary inline-flex items-center gap-1"><ClipboardList className="h-3.5 w-3.5" /> Track Order</Link>
              <Link to="/login" className="hover:text-primary">Staff Login</Link>
            </div>
          </div>
        </div>
        <div className="container mt-8 border-t pt-4 text-center text-xs">
          © {new Date().getFullYear()} {settings.name}. All rights reserved.
        </div>
      </footer>
    </div>
  );
}
