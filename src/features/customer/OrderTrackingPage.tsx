import React, { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Download, MapPin, Phone, Star, Truck, XCircle } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { useBranding } from "@/context/BrandingContext";
import { fetchOrderById, transitionOrderStatus } from "@/services/api";
import { isSupabaseConfigured, supabase } from "@/services/supabase";
import { downloadOrderInvoicePdf, formatCurrency, formatDateTime } from "@/utils/formatters";
import type { OrderStatus } from "@/types/domain";
import { OrderStatusBadge, PaymentStatusBadge, VegIndicator } from "@/components/shared/StatusIndicators";
import { DeliveryMap } from "@/features/customer/DeliveryMap";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/input";

const DELIVERY_STEPS: Array<{ status: OrderStatus; label: string }> = [
  { status: "placed", label: "Order Placed" },
  { status: "confirmed", label: "Order Confirmed" },
  { status: "preparing", label: "Preparing" },
  { status: "ready", label: "Food Ready" },
  { status: "out_for_delivery", label: "Out for Delivery" },
  { status: "delivered", label: "Delivered" },
];

const TAKEAWAY_STEPS: Array<{ status: OrderStatus; label: string }> = [
  { status: "placed", label: "Order Placed" },
  { status: "confirmed", label: "Confirmed" },
  { status: "preparing", label: "Preparing" },
  { status: "ready", label: "Ready for Pickup" },
  { status: "picked_up", label: "Picked Up" },
];

export function OrderTrackingPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { settings } = useBranding();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);

  const { data: order, isLoading, error, refetch } = useQuery({
    queryKey: ["order", id],
    enabled: Boolean(id),
    queryFn: () => fetchOrderById(id!),
  });

  useEffect(() => {
    if (!id || !isSupabaseConfigured) return;
    const channel = supabase
      .channel(`track-order-${id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "orders", filter: `id=eq.${id}` },
        () => queryClient.invalidateQueries({ queryKey: ["order", id] }),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "delivery_assignments", filter: `order_id=eq.${id}` },
        () => queryClient.invalidateQueries({ queryKey: ["order", id] }),
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "delivery_agents" },
        () => queryClient.invalidateQueries({ queryKey: ["order", id] }),
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [id, queryClient]);

  if (isLoading) {
    return <div className="container py-12 text-center text-sm">Loading order details...</div>;
  }

  if (error) {
    return (
      <div className="container max-w-xl py-12">
        <Card className="border-destructive/40 bg-destructive/5">
          <CardContent className="space-y-3 p-6 text-center text-sm">
            <div className="font-semibold text-destructive">Unable to load order details</div>
            <p className="text-xs text-muted-foreground">{(error as Error).message}</p>
            <div className="flex justify-center gap-2 pt-2">
              <Button size="sm" onClick={() => refetch()}>Retry</Button>
              <Button size="sm" variant="outline" onClick={() => navigate("/orders")}>
                Back to My Orders
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!order) {
    return <div className="container py-12 text-center text-sm">Order not found.</div>;
  }

  const assignment = order.delivery_assignments?.[0];
  const agent = assignment?.delivery_agents;
  const steps = order.order_type === "delivery" ? DELIVERY_STEPS : TAKEAWAY_STEPS;
  const effectiveStatus: OrderStatus =
    order.order_type === "delivery" &&
    assignment?.status === "out_for_delivery" &&
    order.order_status !== "delivered"
      ? "out_for_delivery"
      : order.order_type === "delivery" &&
          (assignment?.status === "delivered" || order.order_status === "completed")
        ? "delivered"
        : order.order_status;
  const activeIdx = steps.findIndex(
    (s) =>
      s.status === effectiveStatus ||
      (effectiveStatus === "completed" && s.status === "picked_up"),
  );
  const isCompleted = ["delivered", "picked_up", "completed"].includes(effectiveStatus);

  const handleCancel = async () => {
    try {
      await transitionOrderStatus(order.id, "cancelled", "Cancelled by customer");
      toast.success("Order cancelled");
      queryClient.invalidateQueries({ queryKey: ["order", id] });
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSubmittingReview(true);
    try {
      const { error } = await supabase.from("reviews").insert({
        order_id: order.id,
        food_item_id: order.order_items?.[0]?.food_item_id ?? null,
        customer_id: user.id,
        rating,
        comment,
      });
      if (error) throw error;
      toast.success("Thank you for your review!");
      setComment("");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSubmittingReview(false);
    }
  };

  return (
    <div className="container max-w-4xl space-y-6 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold">Order {order.order_number}</h1>
            <span className="rounded-lg bg-primary/10 px-2.5 py-1 text-sm font-bold text-primary">
              Token {order.token_number}
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            Placed {formatDateTime(order.created_at, settings.timezone)} • Est. ready{" "}
            {formatDateTime(order.estimated_delivery_at, settings.timezone)}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => downloadOrderInvoicePdf(order, settings)}
          >
            <Download className="mr-1.5 h-4 w-4" /> Invoice PDF
          </Button>
          {order.order_status === "placed" && (
            <Button variant="destructive" size="sm" onClick={handleCancel}>
              <XCircle className="mr-1.5 h-4 w-4" /> Cancel Order
            </Button>
          )}
        </div>
      </div>

      {/* Live Timeline */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Live Order Status</CardTitle>
          <div className="flex items-center gap-2">
            <OrderStatusBadge status={effectiveStatus} />
            <PaymentStatusBadge status={order.payment_status} />
          </div>
        </CardHeader>
        <CardContent>
          {order.order_status === "cancelled" ? (
            <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
              Order Cancelled{order.cancellation_reason ? `: ${order.cancellation_reason}` : ""}
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-6">
              {steps.map((step, idx) => {
                const done = activeIdx >= idx;
                return (
                  <div key={step.status} className="flex flex-col items-center text-center">
                    <div
                      className={`flex h-9 w-9 items-center justify-center rounded-full border-2 text-xs font-bold ${
                        done
                          ? "border-primary bg-primary text-white"
                          : "border-muted-foreground/30 bg-muted text-muted-foreground"
                      }`}
                    >
                      {done ? <Check className="h-4 w-4" /> : idx + 1}
                    </div>
                    <span className={`mt-2 text-xs font-medium ${done ? "text-foreground" : "text-muted-foreground"}`}>
                      {step.label}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Assigned Delivery Agent + Opt-in Live Map */}
      {order.order_type === "delivery" && agent && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Truck className="h-5 w-5 text-primary" /> Delivery Partner
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                {agent.avatar_url ? (
                  <img
                    src={agent.avatar_url}
                    alt={agent.full_name}
                    className="h-12 w-12 rounded-full object-cover border"
                  />
                ) : (
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/15 font-bold text-primary">
                    {agent.full_name.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div>
                  <div className="font-semibold">{agent.full_name}</div>
                  <div className="text-xs text-muted-foreground capitalize">
                    {agent.vehicle_type} • {agent.vehicle_registration || "Verified Partner"} • Status:{" "}
                    {assignment.status.replace(/_/g, " ")}
                  </div>
                </div>
              </div>
              <Button asChild variant="outline" size="sm">
                <a href={`tel:${agent.mobile}`} className="gap-1.5">
                  <Phone className="h-4 w-4" /> Call {agent.mobile}
                </a>
              </Button>
            </div>

            {agent.gps_consent_granted && agent.current_lat && agent.current_lng && (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                  <MapPin className="h-3.5 w-3.5" /> Live Partner Location (GPS Consent Active)
                </div>
                <DeliveryMap
                  lat={agent.current_lat}
                  lng={agent.current_lng}
                  agentName={agent.full_name}
                />
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Items & Bill */}
      <Card>
        <CardHeader>
          <CardTitle>Order Items</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {(order.order_items ?? []).map((it) => (
            <div key={it.id} className="flex items-center justify-between border-b pb-2.5 text-sm last:border-none">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 font-medium">
                  <VegIndicator type={it.dietary_type} />
                  <span>
                    {it.quantity}× {it.food_name}
                  </span>
                </div>
                {it.customizations?.length > 0 && (
                  <p className="text-xs text-muted-foreground">
                    {it.customizations.map((c) => c.option_name).join(", ")}
                  </p>
                )}
              </div>
              <span className="font-semibold">
                {formatCurrency(it.item_total, settings.currency_symbol, settings.currency_code)}
              </span>
            </div>
          ))}
          <div className="flex justify-between pt-2 text-base font-bold">
            <span>Total Amount</span>
            <span>{formatCurrency(order.total_amount, settings.currency_symbol, settings.currency_code)}</span>
          </div>
        </CardContent>
      </Card>

      {/* Review & Rating (Eligible Completed Orders Only) */}
      {isCompleted && (
        <Card>
          <CardHeader>
            <CardTitle>Rate Your Order</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmitReview} className="space-y-3">
              <div className="flex items-center gap-2">
                {[1, 2, 3, 4, 5].map((num) => (
                  <button
                    type="button"
                    key={num}
                    onClick={() => setRating(num)}
                    className="p-1"
                  >
                    <Star
                      className={`h-6 w-6 ${
                        num <= rating ? "fill-amber-400 text-amber-400" : "text-muted-foreground"
                      }`}
                    />
                  </button>
                ))}
              </div>
              <Textarea
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Share your feedback about the food and delivery..."
              />
              <Button type="submit" disabled={submittingReview}>
                {submittingReview ? "Submitting..." : "Submit Review"}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      <div className="flex justify-start">
        <Button variant="ghost" onClick={() => navigate("/orders")}>
          ← Back to My Orders
        </Button>
      </div>
    </div>
  );
}
