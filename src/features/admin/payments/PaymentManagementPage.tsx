import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { useBranding } from "@/context/BrandingContext";
import { fetchOrders, recordOrderPayment } from "@/services/api";
import { isSupabaseConfigured, supabase } from "@/services/supabase";
import { exportToCsv, formatCurrency, formatDateTime } from "@/utils/formatters";
import type { Order, PaymentMethod } from "@/types/domain";
import { PaymentStatusBadge } from "@/components/shared/StatusIndicators";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Label } from "@/components/ui/input";
import { Select } from "@/components/ui/controls";

export function PaymentManagementPage() {
  const { settings } = useBranding();
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState("all");
  const [collectOrder, setCollectOrder] = useState<Order | null>(null);
  const [collectMethod, setCollectMethod] = useState<PaymentMethod>("cash");
  const [collectAmount, setCollectAmount] = useState(0);
  const [collectRef, setCollectRef] = useState("");

  const { data: orders = [] } = useQuery({
    queryKey: ["orders", "payments"],
    queryFn: () => fetchOrders({ limit: 300 }),
  });

  const filtered = orders.filter(
    (o) => statusFilter === "all" || o.payment_status === statusFilter,
  );

  const sym = settings.currency_symbol;
  const code = settings.currency_code;

  const handleCollectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!collectOrder) return;
    try {
      await recordOrderPayment({
        orderId: collectOrder.id,
        paymentMethod: collectMethod,
        amount: collectAmount,
        referenceNumber: collectRef || undefined,
      });
      toast.success("Payment recorded");
      setCollectOrder(null);
      queryClient.invalidateQueries({ queryKey: ["orders"] });
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const handleRefund = async (order: Order) => {
    const reason = window.prompt("Refund reason:");
    if (!reason) return;
    if (!isSupabaseConfigured) {
      toast.info("Interactive Preview Mode — connect Supabase & Razorpay to run live refunds.");
      return;
    }
    const { data, error } = await supabase.functions.invoke("initiate-razorpay-refund", {
      body: { order_id: order.id, amount: order.amount_paid, reason },
    });
    if (error || data?.error) {
      const msg = String(data?.error || error?.message || "Refund initiation failed");
      toast.error(
        msg.toLowerCase().includes("edge function")
          ? "Razorpay refund Edge Function is not deployed in Supabase yet."
          : msg,
      );
      return;
    }
    toast.success("Refund processed");
    queryClient.invalidateQueries({ queryKey: ["orders"] });
  };

  const handleExport = () => {
    exportToCsv(
      `payment-report-${new Date().toISOString().slice(0, 10)}.csv`,
      filtered.map((o) => ({
        OrderNumber: o.order_number,
        Customer: o.guest_name,
        Source: o.order_source,
        Type: o.order_type,
        TotalDue: o.total_amount,
        AmountPaid: o.amount_paid,
        RemainingBalance: Math.max(0, Number(o.total_amount) - Number(o.amount_paid)),
        Method: o.payment_method,
        Status: o.payment_status,
        Date: formatDateTime(o.created_at, settings.timezone),
      })),
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Payment Management</h1>
          <p className="text-xs text-muted-foreground">
            Track online Razorpay transactions, cash/UPI/card counter collections, pending dues, and refunds.
          </p>
        </div>
        <div className="flex gap-2">
          <Select className="w-44" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="all">All Payment Statuses</option>
            <option value="pending">Pending</option>
            <option value="partially_paid">Partially Paid</option>
            <option value="successful">Successful</option>
            <option value="cash_collected">Cash Collected</option>
            <option value="failed">Failed</option>
            <option value="refunded">Refunded</option>
          </Select>
          <Button variant="outline" onClick={handleExport}>
            <Download className="mr-1.5 h-4 w-4" /> Export CSV
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Payment Ledger ({filtered.length})</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th className="py-2 pr-3">Order ID</th>
                <th className="py-2 pr-3">Customer</th>
                <th className="py-2 pr-3">Source / Type</th>
                <th className="py-2 pr-3">Due</th>
                <th className="py-2 pr-3">Paid</th>
                <th className="py-2 pr-3">Balance</th>
                <th className="py-2 pr-3">Method</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Date</th>
                <th className="py-2">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((o) => {
                const balance = Math.max(0, Number(o.total_amount) - Number(o.amount_paid));
                return (
                  <tr key={o.id} className="border-b last:border-none">
                    <td className="py-2.5 pr-3 font-semibold">{o.order_number}</td>
                    <td className="py-2.5 pr-3">{o.guest_name}</td>
                    <td className="py-2.5 pr-3 uppercase">
                      {o.order_source} • {o.order_type}
                    </td>
                    <td className="py-2.5 pr-3">{formatCurrency(o.total_amount, sym, code)}</td>
                    <td className="py-2.5 pr-3 font-medium text-emerald-700">
                      {formatCurrency(o.amount_paid, sym, code)}
                    </td>
                    <td className="py-2.5 pr-3 font-semibold text-amber-700">
                      {formatCurrency(balance, sym, code)}
                    </td>
                    <td className="py-2.5 pr-3 uppercase">{o.payment_method}</td>
                    <td className="py-2.5 pr-3">
                      <PaymentStatusBadge status={o.payment_status} />
                    </td>
                    <td className="py-2.5 pr-3">{formatDateTime(o.created_at, settings.timezone)}</td>
                    <td className="py-2.5 flex gap-1.5">
                      {balance > 0 && o.order_status !== "cancelled" && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs"
                          onClick={() => {
                            setCollectOrder(o);
                            setCollectAmount(balance);
                            setCollectMethod("cash");
                            setCollectRef("");
                          }}
                        >
                          Collect
                        </Button>
                      )}
                      {Number(o.amount_paid) > 0 &&
                        !["refunded", "refund_initiated"].includes(o.payment_status) && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 text-xs text-destructive"
                            onClick={() => handleRefund(o)}
                          >
                            <RotateCcw className="mr-1 h-3 w-3" /> Refund
                          </Button>
                        )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {collectOrder && (
        <Dialog open onOpenChange={() => setCollectOrder(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Record Payment — {collectOrder.order_number}</DialogTitle>
            </DialogHeader>
            <form onSubmit={handleCollectSubmit} className="space-y-3 text-sm">
              <div>
                <Label>Payment Method</Label>
                <Select
                  value={collectMethod}
                  onChange={(e) => setCollectMethod(e.target.value as PaymentMethod)}
                >
                  <option value="cash">Cash</option>
                  <option value="upi">UPI</option>
                  <option value="card">Card</option>
                  <option value="cod">COD</option>
                </Select>
              </div>
              <div>
                <Label>Amount ({sym})</Label>
                <Input
                  type="number"
                  step="0.01"
                  required
                  value={collectAmount}
                  onChange={(e) => setCollectAmount(Number(e.target.value))}
                />
              </div>
              <div>
                <Label>Transaction / Reference ID (optional)</Label>
                <Input
                  value={collectRef}
                  onChange={(e) => setCollectRef(e.target.value)}
                  placeholder="UPI Ref / Card Auth"
                />
              </div>
              <Button type="submit" className="w-full">Confirm Payment Collection</Button>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
