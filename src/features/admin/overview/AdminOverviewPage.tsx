import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useBranding } from "@/context/BrandingContext";
import { fetchOrders, fetchSalesAnalytics } from "@/services/api";
import { formatCurrency, getLocalDateString } from "@/utils/formatters";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { Select } from "@/components/ui/controls";

const COLORS = ["#D95D24", "#0F766E", "#2563EB", "#D97706", "#B91C1C", "#7C3AED"];

export function AdminOverviewPage() {
  const { settings } = useBranding();
  const [granularity, setGranularity] = useState<"day" | "month" | "year">("day");
  const [targetDate, setTargetDate] = useState(() => getLocalDateString(settings.timezone));

  const { data: periodData } = useQuery({
    queryKey: ["analytics", granularity, targetDate],
    queryFn: () => fetchSalesAnalytics(granularity, targetDate),
  });

  const { data: orders = [] } = useQuery({
    queryKey: ["orders", "overview"],
    queryFn: () => fetchOrders({ limit: 400 }),
  });

  const sym = settings.currency_symbol;
  const code = settings.currency_code;

  const todayStr = getLocalDateString(settings.timezone);
  const todaysOrders = orders.filter((o) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: settings.timezone }).format(new Date(o.created_at)) === todayStr,
  );

  const summary = periodData?.summary;

  const statusDist = Object.entries(
    orders.reduce<Record<string, number>>((acc, o) => {
      acc[o.order_status] = (acc[o.order_status] || 0) + 1;
      return acc;
    }, {}),
  ).map(([name, value]) => ({ name: name.replace(/_/g, " "), value }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Admin Operations Overview</h1>
          <p className="text-xs text-muted-foreground">
            Live database metrics across Online, POS, Dine-In, Takeaway, and Delivery channels ({settings.timezone}).
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-2">
          <div>
            <Label className="text-xs">Chart Period</Label>
            <Select
              className="w-32"
              value={granularity}
              onChange={(e) => setGranularity(e.target.value as "day" | "month" | "year")}
            >
              <option value="day">Daily</option>
              <option value="month">Monthly</option>
              <option value="year">Yearly</option>
            </Select>
          </div>
          <div>
            <Label className="text-xs">Reference Date</Label>
            <Input
              type="date"
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard title="Period Net Sales" value={formatCurrency(summary?.net_sales ?? 0, sym, code)} sub={`${summary?.total_orders ?? 0} total orders`} />
        <KpiCard title="Today's Revenue" value={formatCurrency(todaysOrders.filter((o) => o.order_status !== "cancelled").reduce((s, o) => s + Number(o.total_amount), 0), sym, code)} sub={`${todaysOrders.length} orders today`} />
        <KpiCard title="Food Units Sold" value={String(summary?.total_food_units_sold ?? 0)} sub={`Completed: ${summary?.completed_orders ?? 0} • Cancelled: ${summary?.cancelled_orders ?? 0}`} />
        <KpiCard title="Pending Payments" value={formatCurrency(summary?.pending_payments ?? 0, sym, code)} sub={`Cash: ${formatCurrency(summary?.cash_collected ?? 0, sym, code)} • Online: ${formatCurrency(summary?.online_collected ?? 0, sym, code)}`} />
      </div>

      {/* Channel & Fulfillment Snapshot */}
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <MiniStat label="Pending Active" value={summary?.pending_orders ?? 0} />
        <MiniStat label="Online Orders" value={orders.filter((o) => o.order_source === "online").length} />
        <MiniStat label="POS / Counter" value={orders.filter((o) => o.order_source !== "online").length} />
        <MiniStat label="Dine-In" value={orders.filter((o) => o.order_type === "dine_in").length} />
        <MiniStat label="Takeaway" value={orders.filter((o) => o.order_type === "takeaway").length} />
        <MiniStat label="Delivery" value={orders.filter((o) => o.order_type === "delivery").length} />
      </div>

      {/* Charts Row */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle className="text-base capitalize">{granularity} Sales Trend</CardTitle>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={periodData?.series ?? []}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="label" fontSize={11} />
                <YAxis fontSize={11} />
                <Tooltip />
                <Bar dataKey="revenue" fill="#D95D24" name="Revenue" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="text-base">Order Source &amp; Payment Mix</CardTitle>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={periodData?.sources ?? []}
                  dataKey="orders"
                  nameKey="source"
                  cx="50%"
                  cy="50%"
                  outerRadius={80}
                  label
                >
                  {(periodData?.sources ?? []).map((_, idx) => (
                    <Cell key={idx} fill={COLORS[idx % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Category & Best-Sellers */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Category Performance</CardTitle>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={periodData?.categories ?? []} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis type="number" fontSize={11} />
                <YAxis type="category" dataKey="category" width={110} fontSize={11} />
                <Tooltip />
                <Bar dataKey="revenue" fill="#0F766E" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Best-Selling Dishes &amp; Status Mix</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {(periodData?.top_items ?? []).slice(0, 6).map((item, idx) => (
              <div key={item.food_item_id || idx} className="flex items-center justify-between border-b pb-2 text-xs last:border-none">
                <span className="font-medium">
                  #{idx + 1} {item.food_name}
                </span>
                <span>
                  <strong>{item.quantity_sold}</strong> sold •{" "}
                  {formatCurrency(item.revenue, sym, code)}
                </span>
              </div>
            ))}
            <div className="flex flex-wrap gap-2 pt-2">
              {statusDist.map((s) => (
                <span key={s.name} className="rounded bg-muted px-2 py-1 text-[11px] capitalize">
                  {s.name}: <strong>{s.value}</strong>
                </span>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function KpiCard({ title, value, sub }: { title: string; value: string; sub: string }) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="text-xs font-medium text-muted-foreground">{title}</div>
        <div className="mt-1 text-2xl font-bold">{value}</div>
        <div className="mt-1 text-[11px] text-muted-foreground">{sub}</div>
      </CardContent>
    </Card>
  );
}

function MiniStat({ label, value }: { label: string; value: number }) {
  return (
    <Card>
      <CardContent className="p-3 text-center">
        <div className="text-lg font-bold">{value}</div>
        <div className="text-[11px] text-muted-foreground">{label}</div>
      </CardContent>
    </Card>
  );
}
