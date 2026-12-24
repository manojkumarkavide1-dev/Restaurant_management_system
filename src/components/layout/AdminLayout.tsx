import React from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  BarChart3,
  Boxes,
  Calculator,
  ChefHat,
  ClipboardCheck,
  CreditCard,
  ExternalLink,
  FileClock,
  LayoutDashboard,
  LogOut,
  Menu,
  QrCode,
  Settings,
  ShoppingBag,
  Star,
  Tag,
  Truck,
  UserCog,
  Users,
  Utensils,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { BrandLogo } from "@/components/shared/BrandLogo";
import { NotificationBell } from "@/components/shared/NotificationBell";
import { Button } from "@/components/ui/button";

const ADMIN_NAV = [
  { to: "/admin", label: "Overview", icon: LayoutDashboard, end: true, roles: ["super_admin", "admin", "cashier"] },
  { to: "/admin/pos", label: "POS – Create Order", icon: Calculator, roles: ["super_admin", "admin", "cashier"] },
  { to: "/admin/menu", label: "Menu Management", icon: Utensils, roles: ["super_admin", "admin"] },
  { to: "/admin/orders", label: "Online Orders", icon: ShoppingBag, roles: ["super_admin", "admin", "cashier"] },
  { to: "/admin/walkin-takeaway", label: "Walk-In & Takeaway", icon: ClipboardCheck, roles: ["super_admin", "admin", "cashier"] },
  { to: "/kitchen", label: "Kitchen Display", icon: ChefHat, roles: ["super_admin", "admin", "kitchen_staff"] },
  { to: "/admin/delivery", label: "Delivery Management", icon: Truck, roles: ["super_admin", "admin"] },
  { to: "/admin/payments", label: "Payment Management", icon: CreditCard, roles: ["super_admin", "admin", "cashier"] },
  { to: "/admin/analytics", label: "Sales & Food Analytics", icon: BarChart3, roles: ["super_admin", "admin", "cashier"] },
  { to: "/admin/inventory", label: "Inventory Management", icon: Boxes, roles: ["super_admin", "admin"] },
  { to: "/admin/customers", label: "Customers", icon: Users, roles: ["super_admin", "admin"] },
  { to: "/admin/coupons", label: "Offers & Coupons", icon: Tag, roles: ["super_admin", "admin"] },
  { to: "/admin/reviews", label: "Reviews & Ratings", icon: Star, roles: ["super_admin", "admin"] },
  { to: "/admin/tables", label: "Tables & QR Menu", icon: QrCode, roles: ["super_admin", "admin", "cashier"] },
  { to: "/admin/settings", label: "Restaurant Settings", icon: Settings, roles: ["super_admin", "admin"] },
  { to: "/admin/staff", label: "Staff Management", icon: UserCog, roles: ["super_admin"] },
  { to: "/admin/audit-logs", label: "Audit Logs", icon: FileClock, roles: ["super_admin", "admin"] },
];

export function AdminLayout() {
  const { profile, roles, hasAnyRole, signOut } = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = React.useState(false);

  const visibleNav = ADMIN_NAV.filter((item) =>
    hasAnyRole(item.roles as never),
  );

  return (
    <div className="flex min-h-screen bg-muted/30">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r bg-card transition-transform lg:static lg:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        } no-print`}
      >
        <div className="flex h-16 items-center justify-between border-b px-4">
          <Link to="/admin">
            <BrandLogo size="sm" />
          </Link>
          <button className="lg:hidden" onClick={() => setSidebarOpen(false)}>
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                    isActive
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t p-3 text-xs">
          <div className="mb-2 truncate font-semibold">{profile?.full_name || "Staff"}</div>
          <div className="mb-3 truncate text-muted-foreground capitalize">
            {roles.join(", ").replace(/_/g, " ")}
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" className="flex-1 gap-1" onClick={() => navigate("/")}>
              <ExternalLink className="h-3.5 w-3.5" /> Store
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={async () => {
                await signOut();
                navigate("/login");
              }}
            >
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex h-16 items-center justify-between border-b bg-card/95 px-4 backdrop-blur lg:px-6">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu className="h-5 w-5" />
            </Button>
            <span className="text-sm font-semibold text-muted-foreground">
              Restaurant Operations &amp; Management
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => navigate("/admin/pos")}>
              + New POS Order
            </Button>
            <NotificationBell />
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
