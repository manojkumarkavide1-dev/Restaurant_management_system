import { useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { BrandingProvider } from "@/context/BrandingContext";
import { CartProvider } from "@/context/CartContext";
import { CustomerLayout } from "@/components/layout/CustomerLayout";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { AgentLayout, KitchenLayout } from "@/components/layout/OperationsLayouts";
import { ProtectedRoute } from "@/components/layout/ProtectedRoute";
import {
  ForgotPasswordPage,
  LoginPage,
  RegisterPage,
  ResetPasswordPage,
} from "@/features/auth/AuthPages";
import { HomePage } from "@/features/customer/HomePage";
import { QrMenuPage } from "@/features/customer/QrMenuPage";
import { CartDrawer } from "@/features/customer/CartDrawer";
import { CheckoutPage } from "@/features/customer/CheckoutPage";
import { OrderTrackingPage } from "@/features/customer/OrderTrackingPage";
import { CustomerDashboardPage, CustomerOrdersPage } from "@/features/customer/CustomerDashboardPage";
import { PosTerminalPage } from "@/features/pos/PosTerminalPage";
import { OrderManagementView } from "@/features/admin/orders/OrderManagementView";
import { KitchenDisplayPage } from "@/features/kitchen/KitchenDisplayPage";
import { MenuManagementPage } from "@/features/admin/menu/MenuManagementPage";
import { DeliveryManagementPage } from "@/features/admin/delivery/DeliveryManagementPage";
import { AgentPortalPage } from "@/features/agent/AgentPortalPage";
import { PaymentManagementPage } from "@/features/admin/payments/PaymentManagementPage";
import { AdminOverviewPage } from "@/features/admin/overview/AdminOverviewPage";
import { AnalyticsPage } from "@/features/admin/analytics/AnalyticsPage";
import { InventoryPage } from "@/features/admin/inventory/InventoryPage";
import { RestaurantSettingsPage } from "@/features/admin/settings/RestaurantSettingsPage";
import { AuditLogsPage, StaffManagementPage } from "@/features/admin/staff/StaffAndAuditPages";
import {
  CouponsPage,
  CustomersPage,
  ReviewsPage,
  TablesQrPage,
} from "@/features/admin/customers/AdminOperationsPages";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
    },
  },
});

function PasswordRecoveryListener() {
  const { passwordRecovery } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const isRecoveryHash = location.hash.includes("type=recovery");
    const isRootRecoveryError =
      location.pathname === "/" &&
      (location.search.includes("error_description") || location.hash.includes("error_description"));
    if (
      (passwordRecovery || isRecoveryHash || isRootRecoveryError) &&
      location.pathname !== "/reset-password"
    ) {
      navigate(`/reset-password${location.search}${location.hash}`, { replace: true });
    }
  }, [location.hash, location.pathname, location.search, navigate, passwordRecovery]);

  return null;
}

export function App() {
  const [cartOpen, setCartOpen] = useState(false);

  return (
    <QueryClientProvider client={queryClient}>
      <BrandingProvider>
        <AuthProvider>
          <CartProvider>
            <BrowserRouter>
              <PasswordRecoveryListener />
              <Routes>
                {/* Public & Customer Website */}
                <Route element={<CustomerLayout onOpenCart={() => setCartOpen(true)} />}>
                  <Route path="/" element={<HomePage />} />
                  <Route path="/menu" element={<QrMenuPage />} />
                  <Route path="/menu/table/:token" element={<QrMenuPage />} />
                  <Route path="/login" element={<LoginPage />} />
                  <Route path="/register" element={<RegisterPage />} />
                  <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                  <Route path="/reset-password" element={<ResetPasswordPage />} />

                  <Route
                    path="/checkout"
                    element={
                      <ProtectedRoute>
                        <CheckoutPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/orders"
                    element={
                      <ProtectedRoute>
                        <CustomerOrdersPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/orders/:id"
                    element={
                      <ProtectedRoute>
                        <OrderTrackingPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/dashboard"
                    element={
                      <ProtectedRoute>
                        <CustomerDashboardPage />
                      </ProtectedRoute>
                    }
                  />
                </Route>

                {/* Kitchen Display System */}
                <Route
                  path="/kitchen"
                  element={
                    <ProtectedRoute allowedRoles={["super_admin", "admin", "kitchen_staff"]}>
                      <KitchenLayout />
                    </ProtectedRoute>
                  }
                >
                  <Route index element={<KitchenDisplayPage />} />
                </Route>

                {/* Delivery Agent Portal */}
                <Route
                  path="/agent"
                  element={
                    <ProtectedRoute allowedRoles={["super_admin", "admin", "delivery_agent"]}>
                      <AgentLayout />
                    </ProtectedRoute>
                  }
                >
                  <Route index element={<AgentPortalPage />} />
                </Route>

                {/* Admin & POS Dashboard */}
                <Route
                  path="/admin"
                  element={
                    <ProtectedRoute allowedRoles={["super_admin", "admin", "cashier"]}>
                      <AdminLayout />
                    </ProtectedRoute>
                  }
                >
                  <Route index element={<AdminOverviewPage />} />
                  <Route path="pos" element={<PosTerminalPage />} />
                  <Route path="orders" element={<OrderManagementView mode="online" />} />
                  <Route
                    path="walkin-takeaway"
                    element={<OrderManagementView mode="walkin_takeaway" />}
                  />
                  <Route path="payments" element={<PaymentManagementPage />} />
                  <Route path="analytics" element={<AnalyticsPage />} />
                  <Route path="tables" element={<TablesQrPage />} />

                  {/* Admin / Super Admin only */}
                  <Route
                    path="menu"
                    element={
                      <ProtectedRoute allowedRoles={["super_admin", "admin"]}>
                        <MenuManagementPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="delivery"
                    element={
                      <ProtectedRoute allowedRoles={["super_admin", "admin"]}>
                        <DeliveryManagementPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="inventory"
                    element={
                      <ProtectedRoute allowedRoles={["super_admin", "admin"]}>
                        <InventoryPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="customers"
                    element={
                      <ProtectedRoute allowedRoles={["super_admin", "admin"]}>
                        <CustomersPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="coupons"
                    element={
                      <ProtectedRoute allowedRoles={["super_admin", "admin"]}>
                        <CouponsPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="reviews"
                    element={
                      <ProtectedRoute allowedRoles={["super_admin", "admin"]}>
                        <ReviewsPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="settings"
                    element={
                      <ProtectedRoute allowedRoles={["super_admin", "admin"]}>
                        <RestaurantSettingsPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="audit-logs"
                    element={
                      <ProtectedRoute allowedRoles={["super_admin", "admin"]}>
                        <AuditLogsPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="staff"
                    element={
                      <ProtectedRoute allowedRoles={["super_admin"]}>
                        <StaffManagementPage />
                      </ProtectedRoute>
                    }
                  />
                </Route>

                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
              <CartDrawer open={cartOpen} onClose={() => setCartOpen(false)} />
            </BrowserRouter>
            <Toaster richColors position="top-right" duration={1000} toastOptions={{ duration: 1000 }} />
          </CartProvider>
        </AuthProvider>
      </BrandingProvider>
    </QueryClientProvider>
  );
}

export default App;
