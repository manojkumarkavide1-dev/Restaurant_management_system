import type { AvailabilityStatus, DietaryType, OrderStatus, PaymentStatus } from "@/types/domain";
import { Badge } from "@/components/ui/badge";

/** Standard Indian Veg / Non-Veg / Egg FSSAI-style square symbol. */
export function VegIndicator({ type, showLabel = false }: { type: DietaryType; showLabel?: boolean }) {
  const config = {
    veg: { border: "border-emerald-600", dot: "bg-emerald-600", text: "Veg", textColor: "text-emerald-700" },
    non_veg: { border: "border-red-600", dot: "bg-red-600", text: "Non-Veg", textColor: "text-red-700" },
    egg: { border: "border-amber-500", dot: "bg-amber-500", text: "Egg", textColor: "text-amber-700" },
  }[type];

  return (
    <span className="inline-flex items-center gap-1.5" title={config.text}>
      <span className={`inline-flex h-4 w-4 items-center justify-center rounded-sm border-2 ${config.border} bg-white`}>
        <span className={`h-2 w-2 rounded-full ${config.dot}`} />
      </span>
      {showLabel && <span className={`text-xs font-medium ${config.textColor}`}>{config.text}</span>}
    </span>
  );
}

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const map: Record<OrderStatus, { label: string; variant: "default" | "secondary" | "destructive" | "success" | "warning" | "info" }> = {
    placed: { label: "Placed", variant: "info" },
    confirmed: { label: "Confirmed", variant: "info" },
    preparing: { label: "Preparing", variant: "warning" },
    ready: { label: "Ready", variant: "success" },
    out_for_delivery: { label: "Out for Delivery", variant: "warning" },
    delivered: { label: "Delivered", variant: "success" },
    picked_up: { label: "Picked Up", variant: "success" },
    completed: { label: "Completed", variant: "success" },
    cancelled: { label: "Cancelled", variant: "destructive" },
  };
  const cfg = map[status] ?? { label: status, variant: "secondary" };
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  const map: Record<PaymentStatus, { label: string; variant: "default" | "secondary" | "destructive" | "success" | "warning" | "info" }> = {
    pending: { label: "Pending", variant: "warning" },
    successful: { label: "Paid Online", variant: "success" },
    cash_collected: { label: "Cash Collected", variant: "success" },
    partially_paid: { label: "Partially Paid", variant: "info" },
    failed: { label: "Failed", variant: "destructive" },
    refund_initiated: { label: "Refund Initiated", variant: "warning" },
    partially_refunded: { label: "Partial Refund", variant: "secondary" },
    refunded: { label: "Refunded", variant: "secondary" },
  };
  const cfg = map[status] ?? { label: status, variant: "secondary" };
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

export function AvailabilityBadge({ status }: { status: AvailabilityStatus }) {
  const map: Record<AvailabilityStatus, { label: string; variant: "success" | "destructive" | "warning" | "info" }> = {
    available: { label: "Available", variant: "success" },
    out_of_stock: { label: "Out of Stock", variant: "destructive" },
    temporarily_unavailable: { label: "Temp. Unavailable", variant: "warning" },
    scheduled: { label: "Scheduled", variant: "info" },
  };
  const cfg = map[status];
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}
