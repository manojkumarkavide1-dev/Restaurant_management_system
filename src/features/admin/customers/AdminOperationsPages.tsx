import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { QRCodeSVG } from "qrcode.react";
import { Plus, Search, Star } from "lucide-react";
import { toast } from "sonner";
import { useBranding } from "@/context/BrandingContext";
import { demoStore } from "@/services/demoStore";
import { fetchCustomerDirectory, fetchOrders, fetchRestaurantTables } from "@/services/api";
import { isSupabaseConfigured, supabase } from "@/services/supabase";
import { formatCurrency, formatDateTime } from "@/utils/formatters";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { Select, Switch } from "@/components/ui/controls";

export function CustomersPage() {
  const { settings } = useBranding();
  const [search, setSearch] = useState("");
  const { data: profiles = [] } = useQuery({
    queryKey: ["profiles", "directory"],
    queryFn: fetchCustomerDirectory,
  });
  const { data: orders = [] } = useQuery({
    queryKey: ["orders", "customers_stats"],
    queryFn: () => fetchOrders({ limit: 500 }),
  });

  const filtered = profiles.filter((p) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return `${p.full_name} ${p.email} ${p.mobile ?? ""}`.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Customer Management</h1>
          <p className="text-xs text-muted-foreground">View registered customers, order counts, and lifetime spend.</p>
        </div>
        <div className="relative w-72">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input placeholder="Search customers..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
        </div>
      </div>

      <Card>
        <CardContent className="overflow-x-auto pt-4">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th className="py-2 pr-3">Name</th>
                <th className="py-2 pr-3">Mobile</th>
                <th className="py-2 pr-3">Email</th>
                <th className="py-2 pr-3">Joined</th>
                <th className="py-2 pr-3">Orders</th>
                <th className="py-2">Total Spending</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => {
                const custOrders = orders.filter((o) => o.customer_id === p.id && o.order_status !== "cancelled");
                const spend = custOrders.reduce((s, o) => s + Number(o.total_amount), 0);
                return (
                  <tr key={p.id} className="border-b last:border-none">
                    <td className="py-2.5 pr-3 font-semibold">{p.full_name || "Customer"}</td>
                    <td className="py-2.5 pr-3">{p.mobile || "—"}</td>
                    <td className="py-2.5 pr-3">{p.email}</td>
                    <td className="py-2.5 pr-3">{formatDateTime(p.created_at, settings.timezone)}</td>
                    <td className="py-2.5 pr-3">{custOrders.length}</td>
                    <td className="py-2.5 font-semibold">
                      {formatCurrency(spend, settings.currency_symbol, settings.currency_code)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}

export function CouponsPage() {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    code: "",
    title: "",
    discount_type: "percentage",
    discount_value: 15,
    max_discount: 100,
    min_order_value: 200,
    scope: "all",
  });

  const { data: coupons = [] } = useQuery({
    queryKey: ["coupons", "admin"],
    queryFn: async () => {
      if (!isSupabaseConfigured) return demoStore.coupons;
      const { data } = await supabase.from("coupons").select("*").order("created_at", { ascending: false });
      return data ?? [];
    },
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const { error } = await supabase.from("coupons").insert({
      ...form,
      code: form.code.toUpperCase().trim(),
    });
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Coupon created");
    setForm({ ...form, code: "", title: "" });
    queryClient.invalidateQueries({ queryKey: ["coupons"] });
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Offers &amp; Coupons Management</h1>
      <div className="grid gap-6 md:grid-cols-12">
        <Card className="md:col-span-5">
          <CardHeader><CardTitle className="text-base">Create New Coupon</CardTitle></CardHeader>
          <CardContent>
            <form onSubmit={handleCreate} className="space-y-3 text-sm">
              <div>
                <Label>Coupon Code</Label>
                <Input required placeholder="FEAST25" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
              </div>
              <div>
                <Label>Title</Label>
                <Input required placeholder="25% Off Weekend Special" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label>Discount Type</Label>
                  <Select value={form.discount_type} onChange={(e) => setForm({ ...form, discount_type: e.target.value })}>
                    <option value="percentage">Percentage (%)</option>
                    <option value="fixed">Fixed Amount</option>
                  </Select>
                </div>
                <div>
                  <Label>Value</Label>
                  <Input type="number" value={form.discount_value} onChange={(e) => setForm({ ...form, discount_value: Number(e.target.value) })} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label>Max Discount</Label>
                  <Input type="number" value={form.max_discount} onChange={(e) => setForm({ ...form, max_discount: Number(e.target.value) })} />
                </div>
                <div>
                  <Label>Min Order</Label>
                  <Input type="number" value={form.min_order_value} onChange={(e) => setForm({ ...form, min_order_value: Number(e.target.value) })} />
                </div>
              </div>
              <div>
                <Label>Scope</Label>
                <Select value={form.scope} onChange={(e) => setForm({ ...form, scope: e.target.value })}>
                  <option value="all">All Orders</option>
                  <option value="first_order">First Order Only</option>
                </Select>
              </div>
              <Button type="submit" className="w-full"><Plus className="mr-1.5 h-4 w-4" /> Create Coupon</Button>
            </form>
          </CardContent>
        </Card>

        <Card className="md:col-span-7">
          <CardHeader><CardTitle className="text-base">Configured Coupons</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {coupons.map((c: Record<string, unknown>) => (
              <div key={String(c.id)} className="flex items-center justify-between rounded-lg border p-3 text-xs">
                <div>
                  <div className="font-bold text-sm text-primary">{String(c.code)}</div>
                  <div>{String(c.title)} • Used {String(c.times_used)} times</div>
                </div>
                <Switch
                  checked={Boolean(c.is_active)}
                  onCheckedChange={async (v) => {
                    await supabase.from("coupons").update({ is_active: v }).eq("id", c.id);
                    queryClient.invalidateQueries({ queryKey: ["coupons"] });
                  }}
                />
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export function ReviewsPage() {
  const queryClient = useQueryClient();
  const { data: reviews = [] } = useQuery({
    queryKey: ["reviews_admin"],
    queryFn: async () => {
      if (!isSupabaseConfigured) return [];
      const { data } = await supabase
        .from("reviews")
        .select("*, profiles(full_name), food_items(name)")
        .order("created_at", { ascending: false });
      return data ?? [];
    },
  });

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Customer Reviews &amp; Ratings</h1>
      <div className="space-y-3">
        {reviews.map((r: Record<string, unknown>) => (
          <Card key={String(r.id)}>
            <CardContent className="flex items-center justify-between gap-4 p-4 text-sm">
              <div>
                <div className="flex items-center gap-2 font-semibold">
                  <span>{(r.profiles as { full_name?: string } | null)?.full_name ?? "Customer"}</span>
                  <span className="inline-flex items-center gap-1 text-amber-500">
                    <Star className="h-4 w-4 fill-amber-400" /> {String(r.rating)}/5
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">{String(r.comment)}</p>
              </div>
              <Switch
                checked={Boolean(r.is_published)}
                onCheckedChange={async (v) => {
                  await supabase.from("reviews").update({ is_published: v }).eq("id", r.id);
                  queryClient.invalidateQueries({ queryKey: ["reviews_admin"] });
                }}
              />
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

export function TablesQrPage() {
  const queryClient = useQueryClient();
  const [tableNo, setTableNo] = useState("");
  const [capacity, setCapacity] = useState(4);

  const { data: tables = [] } = useQuery({
    queryKey: ["restaurant_tables"],
    queryFn: fetchRestaurantTables,
  });

  const handleAddTable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tableNo.trim()) return;
    const { error } = await supabase.from("restaurant_tables").insert({
      table_number: tableNo.trim().toUpperCase(),
      capacity,
    });
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Table created");
    setTableNo("");
    queryClient.invalidateQueries({ queryKey: ["restaurant_tables"] });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Table Management &amp; QR Menu Access</h1>
          <p className="text-xs text-muted-foreground">
            Manage dining tables and print scannable QR codes linking directly to the live digital menu.
          </p>
        </div>
        <form onSubmit={handleAddTable} className="flex gap-2">
          <Input placeholder="Table # (e.g. T8)" value={tableNo} onChange={(e) => setTableNo(e.target.value)} className="w-32" />
          <Input type="number" min={1} value={capacity} onChange={(e) => setCapacity(Number(e.target.value))} className="w-20" />
          <Button type="submit">Add Table</Button>
        </form>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {tables.map((t) => {
          const qrUrl = `${window.location.origin}/menu/table/${t.qr_token}`;
          return (
            <Card key={t.id}>
              <CardContent className="flex flex-col items-center space-y-3 p-5 text-center">
                <div className="flex w-full items-center justify-between">
                  <span className="text-lg font-bold">{t.table_number}</span>
                  <Badge variant={t.status === "available" ? "success" : "warning"}>
                    {t.status}
                  </Badge>
                </div>
                <div className="rounded-xl border bg-white p-3">
                  <QRCodeSVG value={qrUrl} size={120} />
                </div>
                <div className="text-xs text-muted-foreground">Seats {t.capacity} guests</div>
                <Select
                  className="h-8 text-xs"
                  value={t.status}
                  onChange={async (e) => {
                    await supabase
                      .from("restaurant_tables")
                      .update({ status: e.target.value })
                      .eq("id", t.id);
                    queryClient.invalidateQueries({ queryKey: ["restaurant_tables"] });
                  }}
                >
                  <option value="available">Available</option>
                  <option value="occupied">Occupied</option>
                  <option value="reserved">Reserved</option>
                </Select>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
