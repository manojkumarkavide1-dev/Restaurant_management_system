import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AlertTriangle, Download, FileText, Printer } from "lucide-react";
import { useBranding } from "@/context/BrandingContext";
import {
  fetchFoodSalesAnalytics,
  fetchSalesAnalytics,
  fetchSoldOutAnalytics,
} from "@/services/api";
import {
  exportToCsv,
  formatCurrency,
  formatDateTime,
  getLocalDateString,
} from "@/utils/formatters";
import { AvailabilityBadge, VegIndicator } from "@/components/shared/StatusIndicators";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/controls";

function computeWindowDates(
  granularity: "day" | "month" | "year",
  refDate: string,
): { start: string; end: string } {
  const [y, m] = refDate.split("-").map(Number);
  if (granularity === "day") return { start: refDate, end: refDate };
  if (granularity === "month") {
    const start = `${y}-${String(m).padStart(2, "0")}-01`;
    const lastDay = new Date(y, m, 0).getDate();
    const end = `${y}-${String(m).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
    return { start, end };
  }
  return { start: `${y}-01-01`, end: `${y}-12-31` };
}

export function AnalyticsPage() {
  const { settings } = useBranding();
  const [granularity, setGranularity] = useState<"day" | "month" | "year">("day");
  const [targetDate, setTargetDate] = useState(() => getLocalDateString(settings.timezone));

  const autoWindow = useMemo(
    () => computeWindowDates(granularity, targetDate),
    [granularity, targetDate],
  );
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");

  const startDate = customStart || autoWindow.start;
  const endDate = customEnd || autoWindow.end;

  const { data: period } = useQuery({
    queryKey: ["sales_period", granularity, targetDate],
    queryFn: () => fetchSalesAnalytics(granularity, targetDate),
  });

  const { data: foodSales = [] } = useQuery({
    queryKey: ["food_sales", startDate, endDate],
    queryFn: () => fetchFoodSalesAnalytics(startDate, endDate),
  });

  const { data: soldOutRows = [] } = useQuery({
    queryKey: ["sold_out_analytics", startDate, endDate],
    queryFn: () => fetchSoldOutAnalytics(startDate, endDate),
  });

  const sym = settings.currency_symbol;
  const code = settings.currency_code;
  const sum = period?.summary;

  const totalFoodRevenue = foodSales.reduce((s, r) => s + Number(r.revenue), 0);

  const downloadPdfReport = () => {
    const doc = new jsPDF();
    doc.setFontSize(16);
    doc.text(`${settings.name} — ${granularity.toUpperCase()} SALES REPORT`, 14, 16);
    doc.setFontSize(9);
    doc.text(`Window: ${startDate} to ${endDate} (${settings.timezone})`, 14, 22);

    autoTable(doc, {
      startY: 28,
      head: [["Metric", "Value"]],
      body: [
        ["Total Orders", String(sum?.total_orders ?? 0)],
        ["Completed Orders", String(sum?.completed_orders ?? 0)],
        ["Cancelled Orders (Excluded from sales)", String(sum?.cancelled_orders ?? 0)],
        ["Total Food Units Sold", String(sum?.total_food_units_sold ?? 0)],
        ["Gross Sales", formatCurrency(sum?.gross_sales ?? 0, sym, code)],
        ["Discounts", formatCurrency(sum?.discounts ?? 0, sym, code)],
        ["Taxes", formatCurrency(sum?.taxes ?? 0, sym, code)],
        ["Delivery Charges", formatCurrency(sum?.delivery_charges ?? 0, sym, code)],
        ["Net Sales", formatCurrency(sum?.net_sales ?? 0, sym, code)],
        ["Cash Collected", formatCurrency(sum?.cash_collected ?? 0, sym, code)],
        ["Online Collected", formatCurrency(sum?.online_collected ?? 0, sym, code)],
        ["Pending Payments", formatCurrency(sum?.pending_payments ?? 0, sym, code)],
        ["Refunded Amount", formatCurrency(sum?.refunded_amount ?? 0, sym, code)],
      ],
    });

    const nextY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
    autoTable(doc, {
      startY: nextY,
      head: [["Dish", "Category", "Ordered", "Sold", "Cancelled", "Revenue"]],
      body: foodSales.map((f) => [
        f.food_name,
        f.category_name,
        String(f.quantity_ordered),
        String(f.quantity_sold),
        String(f.quantity_cancelled),
        formatCurrency(f.revenue, sym, code),
      ]),
    });

    doc.save(`${granularity}-sales-report-${targetDate}.pdf`);
  };

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Sales &amp; Food Analytics</h1>
          <p className="text-xs text-muted-foreground">
            Reconciled Daily, Monthly, and Yearly sales, food-wise quantities sold, and Sold-Out tracking ({settings.timezone}).
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-2">
          <div>
            <Label className="text-xs">Report Period</Label>
            <div className="flex rounded-lg border bg-card p-1">
              {(["day", "month", "year"] as const).map((g) => (
                <button
                  key={g}
                  onClick={() => {
                    setGranularity(g);
                    setCustomStart("");
                    setCustomEnd("");
                  }}
                  className={`rounded-md px-3 py-1 text-xs font-semibold capitalize ${
                    granularity === g ? "bg-primary text-white" : "text-muted-foreground"
                  }`}
                >
                  {g === "day" ? "Daily" : g === "month" ? "Monthly" : "Yearly"}
                </button>
              ))}
            </div>
          </div>

          <div>
            <Label className="text-xs">Target Date / Month / Year</Label>
            <Input
              type="date"
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
            />
          </div>

          <Button variant="outline" size="sm" onClick={downloadPdfReport}>
            <FileText className="mr-1.5 h-4 w-4" /> PDF Report
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              exportToCsv(
                `food-sales-${startDate}-to-${endDate}.csv`,
                foodSales.map((r) => ({
                  FoodName: r.food_name,
                  Category: r.category_name,
                  Dietary: r.dietary_type,
                  Status: r.availability_status,
                  QtyOrdered: r.quantity_ordered,
                  QtySold: r.quantity_sold,
                  QtyCancelled: r.quantity_cancelled,
                  Orders: r.order_count,
                  AvgSellingPrice: r.avg_selling_price,
                  Revenue: r.revenue,
                  LastSold: r.last_sold_at ?? "",
                })),
              )
            }
          >
            <Download className="mr-1.5 h-4 w-4" /> Food CSV
          </Button>
          <Button variant="ghost" size="sm" onClick={() => window.print()}>
            <Printer className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Period Summary Financial Metrics */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Metric label="Net Sales" val={formatCurrency(sum?.net_sales ?? 0, sym, code)} hint={`Gross: ${formatCurrency(sum?.gross_sales ?? 0, sym, code)}`} />
        <Metric label="Food Units Sold" val={String(sum?.total_food_units_sold ?? 0)} hint={`Avg Order: ${formatCurrency(sum?.average_order_value ?? 0, sym, code)}`} />
        <Metric label="Orders (Done / Cancel)" val={`${sum?.completed_orders ?? 0} / ${sum?.cancelled_orders ?? 0}`} hint={`Total Placed: ${sum?.total_orders ?? 0}`} />
        <Metric label="Cash vs Online Collected" val={formatCurrency((sum?.cash_collected ?? 0) + (sum?.online_collected ?? 0), sym, code)} hint={`Cash ${formatCurrency(sum?.cash_collected ?? 0, sym, code)} • Online ${formatCurrency(sum?.online_collected ?? 0, sym, code)}`} />
        <Metric label="Pending / Refunded" val={formatCurrency(sum?.pending_payments ?? 0, sym, code)} hint={`Refunded: ${formatCurrency(sum?.refunded_amount ?? 0, sym, code)}`} />
      </div>

      <Tabs defaultValue="sales">
        <TabsList className="no-print flex-wrap h-auto">
          <TabsTrigger value="sales">Period Breakdown &amp; Charts</TabsTrigger>
          <TabsTrigger value="food_wise">Food-Wise Sales ({foodSales.length})</TabsTrigger>
          <TabsTrigger value="best_least">Top 10 &amp; Least 10</TabsTrigger>
          <TabsTrigger value="sold_out">
            Food Availability &amp; Sold-Out Analysis ({soldOutRows.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="sales" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base capitalize">
                {granularity} Revenue &amp; Order Comparison
              </CardTitle>
            </CardHeader>
            <CardContent className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={period?.series ?? []}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="label" fontSize={11} />
                  <YAxis fontSize={11} />
                  <Tooltip />
                  <Bar dataKey="revenue" fill="#D95D24" name="Net Sales" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <div className="grid gap-4 md:grid-cols-3">
            <Card>
              <CardHeader><CardTitle className="text-sm">Order Source Split</CardTitle></CardHeader>
              <CardContent className="space-y-2 text-xs">
                {(period?.sources ?? []).map((s) => (
                  <div key={s.source} className="flex justify-between border-b pb-1.5">
                    <span className="uppercase font-medium">{s.source.replace(/_/g, " ")}</span>
                    <span>{s.orders} orders • {formatCurrency(s.revenue, sym, code)}</span>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle className="text-sm">Fulfillment Type Split</CardTitle></CardHeader>
              <CardContent className="space-y-2 text-xs">
                {(period?.types ?? []).map((t) => (
                  <div key={t.type} className="flex justify-between border-b pb-1.5">
                    <span className="uppercase font-medium">{t.type.replace(/_/g, " ")}</span>
                    <span>{t.orders} orders • {formatCurrency(t.revenue, sym, code)}</span>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle className="text-sm">Payment Methods Collected</CardTitle></CardHeader>
              <CardContent className="space-y-2 text-xs">
                {(period?.payments ?? []).map((p) => (
                  <div key={p.method} className="flex justify-between border-b pb-1.5">
                    <span className="uppercase font-medium">{p.method}</span>
                    <span>{p.count} tx • {formatCurrency(p.amount, sym, code)}</span>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="food_wise" className="space-y-4">
          <div className="no-print flex flex-wrap items-end gap-3 rounded-xl border bg-card p-3">
            <div>
              <Label className="text-xs">Custom Start Date</Label>
              <Input type="date" value={customStart} onChange={(e) => setCustomStart(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs">Custom End Date</Label>
              <Input type="date" value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} />
            </div>
            <Button size="sm" variant="ghost" onClick={() => { setCustomStart(""); setCustomEnd(""); }}>
              Reset to {granularity} window
            </Button>
          </div>

          <Card>
            <CardContent className="overflow-x-auto pt-4">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="py-2 pr-3">Food Name</th>
                    <th className="py-2 pr-3">Category</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Ordered</th>
                    <th className="py-2 pr-3">Sold</th>
                    <th className="py-2 pr-3">Cancelled</th>
                    <th className="py-2 pr-3">Orders</th>
                    <th className="py-2 pr-3">Avg Price</th>
                    <th className="py-2 pr-3">Revenue</th>
                    <th className="py-2">Last Sold</th>
                  </tr>
                </thead>
                <tbody>
                  {foodSales.map((row) => (
                    <tr key={row.food_item_id} className="border-b last:border-none">
                      <td className="py-2.5 pr-3 font-medium">
                        <div className="flex items-center gap-1.5">
                          <VegIndicator type={row.dietary_type} />
                          <span>{row.food_name}</span>
                        </div>
                      </td>
                      <td className="py-2.5 pr-3">{row.category_name}</td>
                      <td className="py-2.5 pr-3"><AvailabilityBadge status={row.availability_status} /></td>
                      <td className="py-2.5 pr-3">{row.quantity_ordered}</td>
                      <td className="py-2.5 pr-3 font-bold text-emerald-700">{row.quantity_sold}</td>
                      <td className="py-2.5 pr-3 text-destructive">{row.quantity_cancelled}</td>
                      <td className="py-2.5 pr-3">{row.order_count}</td>
                      <td className="py-2.5 pr-3">{formatCurrency(row.avg_selling_price, sym, code)}</td>
                      <td className="py-2.5 pr-3 font-semibold">{formatCurrency(row.revenue, sym, code)}</td>
                      <td className="py-2.5">{formatDateTime(row.last_sold_at, settings.timezone)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="best_least" className="grid gap-6 md:grid-cols-2">
          <Card>
            <CardHeader><CardTitle className="text-base">Top 10 Best-Selling Dishes</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-xs">
              {(period?.top_items ?? []).map((item, idx) => {
                const share = totalFoodRevenue > 0 ? ((Number(item.revenue) / totalFoodRevenue) * 100).toFixed(1) : "0.0";
                return (
                  <div key={item.food_item_id || idx} className="flex items-center justify-between border-b pb-2 last:border-none">
                    <div>
                      <span className="font-bold mr-1.5">#{idx + 1}</span>
                      <span className="font-medium">{item.food_name}</span>
                    </div>
                    <div className="text-right">
                      <span className="font-bold">{item.quantity_sold} sold</span> •{" "}
                      <span>{formatCurrency(item.revenue, sym, code)} ({share}%)</span>
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">Bottom 10 Least-Selling Dishes</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-xs">
              {(period?.least_items ?? []).map((item, idx) => (
                <div key={item.food_item_id || idx} className="flex items-center justify-between border-b pb-2 last:border-none">
                  <div>
                    <span className="font-medium">{item.food_name}</span>
                    <div className="text-[10px] text-muted-foreground">
                      Last sold: {formatDateTime(item.last_sold_at, settings.timezone)}
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="font-bold">{item.quantity_sold} sold</span> •{" "}
                    <span>{formatCurrency(item.revenue, sym, code)}</span>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="sold_out">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <AlertTriangle className="h-4 w-4 text-amber-500" />
                FOOD AVAILABILITY &amp; SOLD-OUT ANALYSIS
              </CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              {soldOutRows.length === 0 ? (
                <p className="py-8 text-center text-xs text-muted-foreground">
                  No stockouts or manual unavailability intervals recorded in this period.
                </p>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b text-left text-muted-foreground">
                      <th className="py-2 pr-3">Dish</th>
                      <th className="py-2 pr-3">Current Status</th>
                      <th className="py-2 pr-3">Trigger Type</th>
                      <th className="py-2 pr-3">Unavailable From</th>
                      <th className="py-2 pr-3">Restored At</th>
                      <th className="py-2 pr-3">Duration</th>
                      <th className="py-2 pr-3">Sold Before Stockout</th>
                      <th className="py-2">Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {soldOutRows.map((row) => (
                      <tr key={row.history_id} className="border-b last:border-none">
                        <td className="py-2.5 pr-3 font-semibold">{row.food_name}</td>
                        <td className="py-2.5 pr-3"><AvailabilityBadge status={row.current_status} /></td>
                        <td className="py-2.5 pr-3 capitalize">
                          {row.reason_type === "inventory_stockout"
                            ? "Inventory Stockout (Auto)"
                            : row.reason_type === "manual"
                              ? "Manual Disabled"
                              : "Scheduled"}
                        </td>
                        <td className="py-2.5 pr-3">{formatDateTime(row.unavailable_from, settings.timezone)}</td>
                        <td className="py-2.5 pr-3">
                          {row.unavailable_until
                            ? formatDateTime(row.unavailable_until, settings.timezone)
                            : "Still Unavailable"}
                        </td>
                        <td className="py-2.5 pr-3 font-medium">{row.unavailable_minutes} mins</td>
                        <td className="py-2.5 pr-3 font-bold">{row.quantity_sold_before_stockout}</td>
                        <td className="py-2.5 text-muted-foreground">{row.notes || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function Metric({ label, val, hint }: { label: string; val: string; hint: string }) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className="mt-1 text-xl font-bold">{val}</div>
        <div className="mt-1 text-[11px] text-muted-foreground">{hint}</div>
      </CardContent>
    </Card>
  );
}
