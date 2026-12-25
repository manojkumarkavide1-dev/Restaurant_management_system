import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Heart, MapPin, RefreshCw, ShoppingBag, User } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { useBranding } from "@/context/BrandingContext";
import { useCart } from "@/context/CartContext";
import { demoStore } from "@/services/demoStore";
import { fetchAddresses, fetchMenuItems, fetchOrders } from "@/services/api";
import { isSupabaseConfigured, supabase } from "@/services/supabase";
import { downloadOrderInvoicePdf, formatCurrency, formatDateTime } from "@/utils/formatters";
import { OrderStatusBadge, PaymentStatusBadge, VegIndicator } from "@/components/shared/StatusIndicators";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/controls";
import type { Order } from "@/types/domain";

export function CustomerOrdersPage() {
  const { user } = useAuth();
  const { settings } = useBranding();
  const { addItem } = useCart();
  const navigate = useNavigate();

  const { data: orders = [], isLoading, error: ordersError, refetch } = useQuery({
    queryKey: ["orders", "customer", user?.id],
    enabled: Boolean(user),
    queryFn: () => fetchOrders({ customerId: user!.id }),
  });

  const { data: menuItems = [] } = useQuery({
    queryKey: ["food_items", "public"],
    queryFn: () => fetchMenuItems(false),
  });

  const handleReorder = (order: Order) => {
    let added = 0;
    for (const oi of order.order_items ?? []) {
      const match = menuItems.find((m) => m.id === oi.food_item_id);
      if (match && match.availability_status === "available") {
        addItem(match, oi.quantity, oi.customizations ?? [], oi.special_instructions ?? undefined);
        added++;
      }
    }
    if (added > 0) {
      toast.success(`Added ${added} item(s) to your cart`);
      navigate("/checkout");
    } else {
      toast.error("Items from this order are currently unavailable");
    }
  };

  return (
    <div className="container max-w-5xl space-y-6 py-8">
      <h1 className="text-2xl font-bold">My Orders &amp; Live Tracking</h1>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading your orders...</p>
      ) : ordersError ? (
        <Card className="border-destructive/40 bg-destructive/5">
          <CardContent className="space-y-3 p-6 text-center text-sm">
            <p className="font-semibold text-destructive">Could not load orders</p>
            <p className="text-xs text-muted-foreground">{(ordersError as Error).message}</p>
            <Button size="sm" onClick={() => refetch()}>Retry</Button>
          </CardContent>
        </Card>
      ) : orders.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center space-y-3">
            <ShoppingBag className="mx-auto h-10 w-10 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">You haven&apos;t placed any orders yet.</p>
            <Button asChild><Link to="/menu">Browse Menu</Link></Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => (
            <Card key={order.id}>
              <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold">{order.order_number}</span>
                    <span className="rounded bg-muted px-2 py-0.5 text-xs font-semibold">
                      Token {order.token_number}
                    </span>
                    <OrderStatusBadge status={order.order_status} />
                    <PaymentStatusBadge status={order.payment_status} />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {formatDateTime(order.created_at, settings.timezone)} •{" "}
                    {order.order_type.replace("_", " ").toUpperCase()} •{" "}
                    {(order.order_items ?? []).length} item(s)
                  </p>
                  <p className="text-sm font-bold text-primary">
                    {formatCurrency(order.total_amount, settings.currency_symbol, settings.currency_code)}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button size="sm" asChild>
                    <Link to={`/orders/${order.id}`}>Track Order</Link>
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => handleReorder(order)}>
                    <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Reorder
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => downloadOrderInvoicePdf(order, settings)}
                  >
                    <Download className="mr-1.5 h-3.5 w-3.5" /> Invoice
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export function CustomerDashboardPage() {
  const { user, profile, roles, refreshAuth } = useAuth();
  const { settings } = useBranding();
  const queryClient = useQueryClient();

  const [fullName, setFullName] = useState(profile?.full_name ?? "");
  const [mobile, setMobile] = useState(profile?.mobile ?? "");
  const [newPassword, setNewPassword] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    if (profile) {
      setFullName(profile.full_name ?? "");
      setMobile(profile.mobile ?? "");
    }
  }, [profile]);

  const { data: orders = [] } = useQuery({
    queryKey: ["orders", "customer", user?.id],
    enabled: Boolean(user),
    queryFn: () => fetchOrders({ customerId: user!.id }),
  });

  const { data: addresses = [] } = useQuery({
    queryKey: ["addresses", user?.id],
    enabled: Boolean(user),
    queryFn: () => fetchAddresses(user!.id),
  });

  const { data: favorites = [] } = useQuery({
    queryKey: ["favorite_foods_detail", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      if (!isSupabaseConfigured) {
        return demoStore.foods
          .filter((f) => demoStore.favorites.includes(f.id))
          .map((f) => ({ id: `fav-${f.id}`, food_items: f }));
      }
      const { data } = await supabase
        .from("favorite_foods")
        .select("id, food_items(*)")
        .eq("user_id", user!.id);
      return data ?? [];
    },
  });

  const activeOrders = orders.filter(
    (o) => !["delivered", "picked_up", "completed", "cancelled"].includes(o.order_status),
  );

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSavingProfile(true);
    try {
      if (!isSupabaseConfigured) {
        if (profile) {
          profile.full_name = fullName;
          profile.mobile = mobile;
        }
        toast.success("Profile updated (Preview Mode)");
        return;
      }
      const trimmedName = fullName.trim();
      const trimmedMobile = mobile.trim();
      const { error } = await supabase
        .from("profiles")
        .upsert(
          {
            id: user.id,
            email: user.email ?? profile?.email ?? "",
            full_name: trimmedName,
            mobile: trimmedMobile || null,
          },
          { onConflict: "id" },
        )
        .select()
        .single();
      if (error) throw error;

      await supabase.auth.updateUser({
        data: {
          full_name: trimmedName,
          mobile: trimmedMobile || null,
        },
      });

      await refreshAuth();
      toast.success("Profile updated");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      toast.error("Password must be at least 6 characters");
      return;
    }
    if (!isSupabaseConfigured) {
      toast.info("Interactive Preview Mode — connect Supabase in .env to change auth passwords.");
      setNewPassword("");
      return;
    }
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      toast.error(error.message);
    } else {
      toast.success("Password updated successfully");
      setNewPassword("");
    }
  };

  return (
    <div className="container max-w-5xl space-y-6 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Welcome, {profile?.full_name || "Guest"}</h1>
          <p className="text-sm text-muted-foreground">
            Manage your orders, saved addresses, favourites, and account settings.
          </p>
        </div>
        <div className="rounded-xl border bg-card px-4 py-2 text-right">
          <div className="text-xs text-muted-foreground">Loyalty Points</div>
          <div className="text-lg font-bold text-primary">{profile?.loyalty_points ?? 0} pts</div>
        </div>
      </div>

      <Tabs defaultValue="orders">
        <TabsList className="flex-wrap h-auto">
          <TabsTrigger value="orders">Orders ({orders.length})</TabsTrigger>
          <TabsTrigger value="addresses">Addresses ({addresses.length})</TabsTrigger>
          <TabsTrigger value="favorites">Favourites ({favorites.length})</TabsTrigger>
          <TabsTrigger value="profile">Profile &amp; Password</TabsTrigger>
        </TabsList>

        <TabsContent value="orders" className="space-y-4">
          {activeOrders.length > 0 && (
            <Card className="border-primary/40 bg-accent/30">
              <CardHeader>
                <CardTitle className="text-base">Active Orders ({activeOrders.length})</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {activeOrders.map((o) => (
                  <div key={o.id} className="flex items-center justify-between rounded-lg bg-card p-3 border">
                    <div>
                      <span className="font-semibold">{o.order_number}</span> •{" "}
                      <OrderStatusBadge status={o.order_status} />
                    </div>
                    <Button size="sm" asChild>
                      <Link to={`/orders/${o.id}`}>Track Live</Link>
                    </Button>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          <div className="space-y-3">
            {orders.map((o) => (
              <Card key={o.id}>
                <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div>
                    <div className="flex items-center gap-2 font-semibold">
                      <span>{o.order_number}</span>
                      <OrderStatusBadge status={o.order_status} />
                      <PaymentStatusBadge status={o.payment_status} />
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {formatDateTime(o.created_at, settings.timezone)} •{" "}
                      {formatCurrency(o.total_amount, settings.currency_symbol, settings.currency_code)}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" asChild>
                      <Link to={`/orders/${o.id}`}>Details</Link>
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => downloadOrderInvoicePdf(o, settings)}
                    >
                      <Download className="h-4 w-4" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="addresses" className="space-y-3">
          {addresses.map((a) => (
            <Card key={a.id}>
              <CardContent className="flex items-center justify-between p-4">
                <div className="flex items-start gap-2.5">
                  <MapPin className="mt-0.5 h-4 w-4 text-primary" />
                  <div className="text-sm">
                    <div className="font-semibold">
                      {a.label} — {a.recipient_name} ({a.mobile})
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {a.address_line}, {a.city} - {a.pin_code}
                    </div>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-destructive"
                  onClick={async () => {
                    await supabase.from("addresses").delete().eq("id", a.id);
                    queryClient.invalidateQueries({ queryKey: ["addresses", user?.id] });
                    toast.success("Address deleted");
                  }}
                >
                  Delete
                </Button>
              </CardContent>
            </Card>
          ))}
        </TabsContent>

        <TabsContent value="favorites" className="grid gap-3 sm:grid-cols-2">
          {favorites.map((row: { id: string; food_items: unknown }) => {
            const food = row.food_items as { id: string; name: string; current_price: number; dietary_type: "veg" | "non_veg" | "egg" } | null;
            if (!food) return null;
            return (
              <Card key={row.id}>
                <CardContent className="flex items-center justify-between p-4">
                  <div className="flex items-center gap-2">
                    <VegIndicator type={food.dietary_type} />
                    <div>
                      <div className="font-semibold text-sm">{food.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {formatCurrency(food.current_price, settings.currency_symbol, settings.currency_code)}
                      </div>
                    </div>
                  </div>
                  <Heart className="h-4 w-4 fill-rose-500 text-rose-500" />
                </CardContent>
              </Card>
            );
          })}
        </TabsContent>

        <TabsContent value="profile" className="grid gap-6 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <User className="h-4 w-4" /> Profile Information
              </CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveProfile} className="space-y-3">
                <div>
                  <Label>Full Name</Label>
                  <Input value={fullName} onChange={(e) => setFullName(e.target.value)} />
                </div>
                <div>
                  <Label>Mobile</Label>
                  <Input value={mobile} onChange={(e) => setMobile(e.target.value)} />
                </div>
                <div>
                  <Label>Email</Label>
                  <Input value={user?.email ?? profile?.email ?? ""} disabled />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-xs">
                  <span>
                    Active Role:{" "}
                    <strong className="capitalize">
                      {roles.map((r) => r.replace(/_/g, " ")).join(", ") || "customer"}
                    </strong>
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 gap-1 px-2 text-xs"
                      onClick={async () => {
                        await refreshAuth();
                        toast.success("Permissions refreshed");
                      }}
                    >
                      <RefreshCw className="h-3 w-3" /> Refresh Role
                    </Button>
                    {roles.some((r) => ["super_admin", "admin", "cashier"].includes(r)) && (
                      <Link
                        to="/admin"
                        className="inline-flex h-7 items-center rounded-md bg-primary px-2.5 text-xs font-medium text-primary-foreground"
                      >
                        Open Admin
                      </Link>
                    )}
                  </div>
                </div>
                <Button type="submit" disabled={savingProfile}>
                  {savingProfile ? "Saving..." : "Save Profile"}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Change Password</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleChangePassword} className="space-y-3">
                <div>
                  <Label>New Password</Label>
                  <Input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="At least 6 characters"
                  />
                </div>
                <Button type="submit" variant="secondary">Update Password</Button>
              </form>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
