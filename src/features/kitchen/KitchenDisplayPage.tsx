import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing, Volume2, VolumeX } from "lucide-react";
import { toast } from "sonner";
import { demoStore } from "@/services/demoStore";
import { isSupabaseConfigured, supabase } from "@/services/supabase";
import { useBranding } from "@/context/BrandingContext";
import { formatDateTime } from "@/utils/formatters";
import type { KitchenStatus, Order } from "@/types/domain";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

function playChime() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.25);
  } catch {
    // Ignore autoplay restriction
  }
}

interface KitchenTicket {
  id: string;
  order_id: string;
  token_number: string;
  kitchen_status: KitchenStatus;
  created_at: string;
  orders: Order;
}

export function KitchenDisplayPage() {
  const { settings } = useBranding();
  const queryClient = useQueryClient();
  const [soundEnabled, setSoundEnabled] = useState(true);
  const soundRef = useRef(soundEnabled);
  soundRef.current = soundEnabled;

  const { data: tickets = [], isLoading } = useQuery({
    queryKey: ["kitchen_orders"],
    queryFn: async () => {
      if (!isSupabaseConfigured) {
        return demoStore.orders
          .filter(
            (o) =>
              o.kitchen_orders &&
              !["completed", "cancelled"].includes(o.kitchen_orders.kitchen_status),
          )
          .map((o) => ({
            id: `ko-${o.id}`,
            order_id: o.id,
            token_number: o.token_number,
            kitchen_status: o.kitchen_orders!.kitchen_status,
            created_at: o.created_at,
            orders: o,
          })) as KitchenTicket[];
      }
      const { data, error } = await supabase
        .from("kitchen_orders")
        .select("*, orders(*, order_items(*))")
        .neq("kitchen_status", "completed")
        .neq("kitchen_status", "cancelled")
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as KitchenTicket[];
    },
  });

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const channel = supabase
      .channel("kitchen-kds-live")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "kitchen_orders" },
        () => {
          if (soundRef.current) playChime();
          toast.info("New incoming kitchen ticket!");
          queryClient.invalidateQueries({ queryKey: ["kitchen_orders"] });
        },
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "kitchen_orders" },
        () => {
          queryClient.invalidateQueries({ queryKey: ["kitchen_orders"] });
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [queryClient]);

  const updateTicket = async (orderId: string, next: KitchenStatus) => {
    if (!isSupabaseConfigured) {
      demoStore.updateKitchen(orderId, next);
      toast.success(`Kitchen status updated to ${next}`);
      queryClient.invalidateQueries({ queryKey: ["kitchen_orders"] });
      return;
    }
    const { error } = await supabase.rpc("update_kitchen_status", {
      p_order_id: orderId,
      p_kitchen_status: next,
    });
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`Kitchen status updated to ${next}`);
    queryClient.invalidateQueries({ queryKey: ["kitchen_orders"] });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <BellRing className="h-5 w-5 text-amber-400" />
          <h1 className="text-xl font-bold">Live Kitchen Queue ({tickets.length})</h1>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setSoundEnabled((v) => !v)}
          className="gap-2"
        >
          {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          {soundEnabled ? "Sound Alerts On" : "Muted"}
        </Button>
      </div>

      {isLoading ? (
        <p className="text-sm text-slate-400">Loading kitchen tickets...</p>
      ) : tickets.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-12 text-center text-slate-400">
          All caught up! No active tickets in the kitchen.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {tickets.map((t) => {
            const ord = t.orders;
            const statusColor =
              t.kitchen_status === "new"
                ? "border-amber-500"
                : t.kitchen_status === "preparing"
                  ? "border-sky-500"
                  : t.kitchen_status === "ready"
                    ? "border-emerald-500"
                    : "border-slate-700";

            return (
              <Card key={t.id} className={`border-2 bg-slate-900 text-slate-100 ${statusColor}`}>
                <CardHeader className="border-b border-slate-800 pb-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <CardTitle className="text-lg font-extrabold text-amber-400">
                        {t.token_number}
                      </CardTitle>
                      <div className="text-xs text-slate-400">
                        {ord?.order_number} • {ord?.order_type.replace("_", " ").toUpperCase()}
                        {ord?.table_number ? ` • Table ${ord.table_number}` : ""}
                      </div>
                    </div>
                    <Badge
                      variant={
                        t.kitchen_status === "ready"
                          ? "success"
                          : t.kitchen_status === "preparing"
                            ? "info"
                            : "warning"
                      }
                    >
                      {t.kitchen_status.toUpperCase()}
                    </Badge>
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {formatDateTime(t.created_at, settings.timezone)}
                  </div>
                </CardHeader>

                <CardContent className="space-y-4 pt-4">
                  <ul className="space-y-2 text-sm">
                    {(ord?.order_items ?? []).map((item) => (
                      <li key={item.id} className="rounded-lg bg-slate-800/80 p-2.5">
                        <div className="flex items-center justify-between font-semibold">
                          <span>
                            {item.quantity}× {item.food_name}
                          </span>
                          <span className="text-xs uppercase text-slate-400">
                            {item.dietary_type.replace("_", " ")}
                          </span>
                        </div>
                        {item.customizations?.length > 0 && (
                          <div className="mt-1 text-xs text-amber-300">
                            {item.customizations.map((c) => c.option_name).join(" • ")}
                          </div>
                        )}
                        {item.special_instructions && (
                          <div className="mt-1 text-xs italic text-rose-300">
                            Note: {item.special_instructions}
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>

                  {ord?.special_instructions && (
                    <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-200">
                      Order Note: {ord.special_instructions}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2 pt-2">
                    {t.kitchen_status === "new" && (
                      <Button
                        size="sm"
                        className="col-span-2"
                        onClick={() => updateTicket(t.order_id, "accepted")}
                      >
                        Accept Ticket
                      </Button>
                    )}
                    {["new", "accepted"].includes(t.kitchen_status) && (
                      <Button
                        size="sm"
                        variant="secondary"
                        className="col-span-2"
                        onClick={() => updateTicket(t.order_id, "preparing")}
                      >
                        Start Preparing
                      </Button>
                    )}
                    {t.kitchen_status === "preparing" && (
                      <Button
                        size="sm"
                        className="col-span-2 bg-emerald-600 hover:bg-emerald-700"
                        onClick={() => updateTicket(t.order_id, "ready")}
                      >
                        Mark Food Ready
                      </Button>
                    )}
                    {t.kitchen_status === "ready" && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="col-span-2 text-slate-900 bg-white"
                        onClick={() => updateTicket(t.order_id, "completed")}
                      >
                        {ord?.order_type === "delivery"
                          ? "Handed Off for Delivery"
                          : "Mark Completed"}
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
