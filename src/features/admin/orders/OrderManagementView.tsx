import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Download, Printer, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { useBranding } from "@/context/BrandingContext";
import {
  deleteClosedOrder,
  fetchOrders,
  recordOrderPayment,
  transitionOrderStatus,
} from "@/services/api";
import { isSupabaseConfigured, supabase } from "@/services/supabase";
import { downloadOrderInvoicePdf, formatCurrency, formatDateTime } from "@/utils/formatters";
import type { Order, OrderStatus, PaymentMethod } from "@/types/domain";
import { OrderStatusBadge, PaymentStatusBadge } from "@/components/shared/StatusIndicators";
import { PrintReceipt } from "@/components/shared/PrintReceipt";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select } from "@/components/ui/controls";

export function OrderManagementView({ mode }: { mode: "online" | "walkin_takeaway" }) {
  const { settings } = useBranding();
  const { hasAnyRole } = useAuth();
  const canDeleteOrders = hasAnyRole(["super_admin", "admin"]);
  const queryClient = useQueryClient();

  const [typeFilter, setTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [payFilter, setPayFilter] = useState("all");
  const [receiptOrder, setReceiptOrder] = useState<Order | null>(null);

  const { data: orders = [], isLoading } = useQuery({
    queryKey: ["orders", "admin"],
    queryFn: () => fetchOrders({ limit: 250 }),
  });

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const channel = supabase
      .channel(`admin-orders-${mode}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, () => {
        queryClient.invalidateQueries({ queryKey: ["orders", "admin"] });
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [mode, queryClient]);

  const scoped = orders.filter((o) => {
    if (mode === "online") {
      if (o.order_source !== "online") return false;
    } else {
      if (!(o.order_type === "takeaway" || o.order_type === "dine_in" || o.order_source !== "online")) {
        return false;
      }
    }
    if (typeFilter !== "all" && o.order_type !== typeFilter) return false;
    if (statusFilter !== "all" && o.order_status !== statusFilter) return false;
    if (payFilter !== "all" && o.payment_status !== payFilter) return false;
    return true;
  });

  const handleStatus = async (orderId: string, next: OrderStatus) => {
    try {
      let reason: string | undefined;
      if (next === "cancelled") {
        reason = window.prompt("Enter rejection/cancellation reason:") || "Rejected by restaurant";
      }
      await transitionOrderStatus(orderId, next, reason);
      toast.success(`Order updated to ${next.replace(/_/g, " ")}`);
      queryClient.invalidateQueries({ queryKey: ["orders", "admin"] });
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const handleVerifyCash = async (order: Order, method: PaymentMethod) => {
    const balance = Math.max(0, Number(order.total_amount) - Number(order.amount_paid));
    if (balance <= 0) return;
    try {
      await recordOrderPayment({
        orderId: order.id,
        paymentMethod: method,
        amount: balance,
        notes: "Collected at counter",
      });
      toast.success("Payment collection recorded");
      queryClient.invalidateQueries({ queryKey: ["orders", "admin"] });
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const handleDeleteOrder = async (order: Order) => {
    if (!window.confirm(`Delete order ${order.order_number}? This action cannot be undone.`)) {
      return;
    }
    try {
      await deleteClosedOrder(order.id);
      toast.success(`Order ${order.order_number} deleted`);
      queryClient.invalidateQueries({ queryKey: ["orders"] });
      queryClient.invalidateQueries({ queryKey: ["analytics"] });
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const sym = settings.currency_symbol;
  const code = settings.currency_code;

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">
            {mode === "online" ? "Online Order Management" : "Walk-In & Takeaway Management"}
          </h1>
          <p className="text-xs text-muted-foreground">
            {mode === "online"
              ? "Accept, prepare, dispatch, and track customer website orders."
              : "Manage online takeaways, manual counter takeaways, and dine-in table orders."}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Select className="w-36" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
            <option value="all">All Types</option>
            <option value="dine_in">Dine-In</option>
            <option value="takeaway">Takeaway</option>
            <option value="delivery">Delivery</option>
          </Select>
          <Select className="w-40" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="all">All Statuses</option>
            <option value="placed">Placed</option>
            <option value="confirmed">Confirmed</option>
            <option value="preparing">Preparing</option>
            <option value="ready">Ready</option>
            <option value="picked_up">Picked Up</option>
            <option value="delivered">Delivered</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </Select>
          <Select className="w-40" value={payFilter} onChange={(e) => setPayFilter(e.target.value)}>
            <option value="all">All Payments</option>
            <option value="pending">Pending</option>
            <option value="cash_collected">Cash Collected</option>
            <option value="successful">Paid Online</option>
            <option value="partially_paid">Partially Paid</option>
          </Select>
        </div>
      </div>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading orders...</p>
      ) : scoped.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            No orders matching these filters.
          </CardContent>
        </Card>
      ) : (
        <div className="no-print space-y-3">
          {scoped.map((order) => {
            const balance = Math.max(0, Number(order.total_amount) - Number(order.amount_paid));
            return (
              <Card key={order.id}>
                <CardContent className="flex flex-col gap-4 p-4 lg:flex-row lg:items-center lg:justify-between">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold">{order.order_number}</span>
                      <span className="rounded bg-primary/10 px-2 py-0.5 text-xs font-bold text-primary">
                        Token {order.token_number}
                      </span>
                      {order.table_number && (
                        <span className="rounded bg-secondary px-2 py-0.5 text-xs font-semibold">
                          Table {order.table_number}
                        </span>
                      )}
                      <span className="rounded border px-2 py-0.5 text-[11px] uppercase">
                        {order.order_source.replace("_", " ")} • {order.order_type.replace("_", " ")}
                      </span>
                      <OrderStatusBadge status={order.order_status} />
                      <PaymentStatusBadge status={order.payment_status} />
                    </div>

                    <div className="text-xs text-muted-foreground">
                      Customer: <strong>{order.guest_name}</strong>
                      {order.guest_phone ? ` (${order.guest_phone})` : ""} •{" "}
                      {formatDateTime(order.created_at, settings.timezone)}
                      {order.pickup_time &&
                        ` • Pickup: ${formatDateTime(order.pickup_time, settings.timezone)}`}
                    </div>

                    <div className="text-xs">
                      {(order.order_items ?? [])
                        .map((i) => `${i.quantity}× ${i.food_name}`)
                        .join(", ")}
                    </div>

                    <div className="text-sm font-bold">
                      Total: {formatCurrency(order.total_amount, sym, code)}{" "}
                      <span className="text-xs font-normal text-muted-foreground">
                        (Paid: {formatCurrency(order.amount_paid, sym, code)} • Method:{" "}
                        {order.payment_method.toUpperCase()})
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {order.order_status === "placed" && (
                      <>
                        <Button size="sm" onClick={() => handleStatus(order.id, "confirmed")}>
                          <Check className="mr-1 h-3.5 w-3.5" /> Accept
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() => handleStatus(order.id, "cancelled")}
                        >
                          Reject
                        </Button>
                      </>
                    )}
                    {order.order_status === "confirmed" && (
                      <Button size="sm" onClick={() => handleStatus(order.id, "preparing")}>
                        Start Preparing
                      </Button>
                    )}
                    {order.order_status === "preparing" && (
                      <Button size="sm" onClick={() => handleStatus(order.id, "ready")}>
                        Mark Ready
                      </Button>
                    )}
                    {order.order_status === "ready" && order.order_type === "takeaway" && (
                      <Button size="sm" onClick={() => handleStatus(order.id, "picked_up")}>
                        Mark Picked Up
                      </Button>
                    )}
                    {order.order_status === "ready" && order.order_type === "dine_in" && (
                      <Button size="sm" onClick={() => handleStatus(order.id, "completed")}>
                        Mark Completed
                      </Button>
                    )}
                    {order.order_status === "ready" && order.order_type === "delivery" && (
                      <Button size="sm" onClick={() => handleStatus(order.id, "out_for_delivery")}>
                        Out for Delivery
                      </Button>
                    )}
                    {order.order_status === "out_for_delivery" &&
                      order.order_type === "delivery" && (
                        <Button
                          size="sm"
                          className="bg-emerald-600 hover:bg-emerald-700"
                          onClick={() => handleStatus(order.id, "delivered")}
                        >
                          Mark Delivered
                        </Button>
                      )}
                    {balance > 0 && order.order_status !== "cancelled" && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => handleVerifyCash(order, "cash")}
                      >
                        Collect {formatCurrency(balance, sym, code)} Cash
                      </Button>
                    )}
                    <Button size="sm" variant="outline" onClick={() => setReceiptOrder(order)}>
                      <Printer className="mr-1 h-3.5 w-3.5" /> Receipt
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => downloadOrderInvoicePdf(order, settings)}
                    >
                      <Download className="h-4 w-4" />
                    </Button>
                    {canDeleteOrders &&
                      ["delivered", "completed", "picked_up", "cancelled"].includes(
                        order.order_status,
                      ) && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-destructive border-destructive/40 hover:bg-destructive/10"
                          onClick={() => handleDeleteOrder(order)}
                        >
                          <Trash2 className="mr-1 h-3.5 w-3.5" /> Delete
                        </Button>
                      )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {receiptOrder && (
        <Dialog open onOpenChange={() => setReceiptOrder(null)}>
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle>Receipt #{receiptOrder.order_number}</DialogTitle>
            </DialogHeader>
            <PrintReceipt order={receiptOrder} />
            <Button className="no-print w-full" onClick={() => window.print()}>
              <Printer className="mr-1.5 h-4 w-4" /> Print Thermal Receipt
            </Button>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
