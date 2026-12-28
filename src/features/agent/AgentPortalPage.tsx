import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MapPin, Navigation, Phone } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { useBranding } from "@/context/BrandingContext";
import { demoStore } from "@/services/demoStore";
import { recordOrderPayment } from "@/services/api";
import { isSupabaseConfigured, supabase } from "@/services/supabase";
import { formatCurrency } from "@/utils/formatters";
import type { DeliveryAgent, DeliveryStatus, Order } from "@/types/domain";
import { OrderStatusBadge, PaymentStatusBadge } from "@/components/shared/StatusIndicators";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/controls";

export function AgentPortalPage() {
  const { user } = useAuth();
  const { settings } = useBranding();
  const queryClient = useQueryClient();

  const { data: agent } = useQuery({
    queryKey: ["agent_self", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      if (!isSupabaseConfigured) {
        return demoStore.agents[0] ?? null;
      }
      const { data } = await supabase
        .from("delivery_agents")
        .select("*")
        .eq("user_id", user!.id)
        .maybeSingle();
      return data as DeliveryAgent | null;
    },
  });

  const { data: assignments = [] } = useQuery({
    queryKey: ["agent_assignments", agent?.id],
    enabled: Boolean(agent),
    queryFn: async () => {
      if (!isSupabaseConfigured) {
        return demoStore.orders
          .filter((o) => o.delivery_assignments?.some((a) => a.delivery_agents?.id === agent!.id))
          .map((o) => {
            const assign = o.delivery_assignments!.find((a) => a.delivery_agents?.id === agent!.id)!;
            return {
              id: assign.id,
              status: assign.status,
              order_id: o.id,
              orders: o,
            };
          });
      }
      const { data, error } = await supabase
        .from("delivery_assignments")
        .select(
          "id, status, order_id, orders(id, order_number, token_number, guest_name, guest_phone, delivery_address_snapshot, total_amount, amount_paid, payment_method, payment_status, order_status)",
        )
        .eq("agent_id", agent!.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as Array<{
        id: string;
        status: DeliveryStatus;
        order_id: string;
        orders: Order;
      }>;
    },
  });

  // Realtime updates for newly assigned orders
  useEffect(() => {
    if (!agent || !isSupabaseConfigured) return;
    const ch = supabase
      .channel(`agent-live-${agent.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "delivery_assignments", filter: `agent_id=eq.${agent.id}` },
        () => queryClient.invalidateQueries({ queryKey: ["agent_assignments", agent.id] }),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [agent, queryClient]);

  // Opt-in GPS tracking ONLY when agent explicitly grants consent
  useEffect(() => {
    if (!agent?.gps_consent_granted || !navigator.geolocation) return;
    const watchId = navigator.geolocation.watchPosition(
      async (pos) => {
        await supabase
          .from("delivery_agents")
          .update({
            current_lat: pos.coords.latitude,
            current_lng: pos.coords.longitude,
            location_updated_at: new Date().toISOString(),
          })
          .eq("id", agent.id);
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 10000 },
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [agent?.id, agent?.gps_consent_granted]);

  const updateDelivery = async (orderId: string, status: DeliveryStatus) => {
    if (!isSupabaseConfigured) {
      demoStore.updateDelivery(orderId, status);
      toast.success(`Delivery updated: ${status.replace(/_/g, " ")}`);
      queryClient.invalidateQueries({ queryKey: ["agent_assignments", agent?.id] });
      return;
    }
    const { error } = await supabase.rpc("update_delivery_status", {
      p_order_id: orderId,
      p_status: status,
    });
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`Delivery updated: ${status.replace(/_/g, " ")}`);
    queryClient.invalidateQueries({ queryKey: ["agent_assignments", agent?.id] });
    queryClient.invalidateQueries({ queryKey: ["agent_self", user?.id] });
    queryClient.invalidateQueries({ queryKey: ["orders"] });
  };

  if (!agent) {
    return (
      <Card>
        <CardContent className="py-12 text-center text-sm text-muted-foreground">
          No delivery agent profile linked to this account yet. Contact your restaurant administrator.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4">
          <div>
            <CardTitle>Delivery Partner Console</CardTitle>
            <p className="text-xs text-muted-foreground">
              {agent.vehicle_type.toUpperCase()} ({agent.vehicle_registration}) • Completed:{" "}
              {agent.total_deliveries}
            </p>
          </div>
          <div className="flex flex-wrap gap-4 text-xs">
            <label className="flex items-center gap-2">
              <span className="font-medium">Available for Deliveries</span>
              <Switch
                checked={agent.is_available}
                onCheckedChange={async (v) => {
                  await supabase
                    .from("delivery_agents")
                    .update({ is_available: v })
                    .eq("id", agent.id);
                  queryClient.invalidateQueries({ queryKey: ["agent_self", user?.id] });
                }}
              />
            </label>
            <label className="flex items-center gap-2">
              <Navigation className="h-3.5 w-3.5 text-primary" />
              <span className="font-medium">Share Live GPS (Consent)</span>
              <Switch
                checked={agent.gps_consent_granted}
                onCheckedChange={async (v) => {
                  await supabase
                    .from("delivery_agents")
                    .update({ gps_consent_granted: v })
                    .eq("id", agent.id);
                  queryClient.invalidateQueries({ queryKey: ["agent_self", user?.id] });
                }}
              />
            </label>
          </div>
        </CardHeader>
      </Card>

      <div className="space-y-4">
        {assignments.length === 0 ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              No deliveries assigned to you right now.
            </CardContent>
          </Card>
        ) : (
          assignments.map((a) => {
            const ord = a.orders;
            const codDue = Math.max(0, Number(ord.total_amount) - Number(ord.amount_paid));
            return (
              <Card key={a.id}>
                <CardContent className="space-y-3 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-bold">{ord.order_number}</span>
                      <span className="rounded bg-muted px-2 py-0.5 text-xs font-semibold">
                        Token {ord.token_number}
                      </span>
                      <OrderStatusBadge status={ord.order_status} />
                      <PaymentStatusBadge status={ord.payment_status} />
                    </div>
                    <div className="text-sm font-bold text-primary">
                      {formatCurrency(ord.total_amount, settings.currency_symbol, settings.currency_code)}
                    </div>
                  </div>

                  <div className="rounded-lg bg-muted/40 p-3 text-xs space-y-1">
                    <div className="font-semibold">Recipient: {ord.guest_name}</div>
                    <div className="flex items-start gap-1.5 text-muted-foreground">
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                      <span>
                        {ord.delivery_address_snapshot?.address_line}
                        {ord.delivery_address_snapshot?.landmark
                          ? ` (${ord.delivery_address_snapshot.landmark})`
                          : ""}
                        , {ord.delivery_address_snapshot?.city} -{" "}
                        {ord.delivery_address_snapshot?.pin_code}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {ord.guest_phone && (
                      <Button size="sm" variant="outline" asChild>
                        <a href={`tel:${ord.guest_phone}`} className="gap-1.5">
                          <Phone className="h-3.5 w-3.5" /> Call Customer
                        </a>
                      </Button>
                    )}

                    {a.status === "assigned" && (
                      <Button size="sm" onClick={() => updateDelivery(ord.id, "accepted")}>
                        Accept Delivery
                      </Button>
                    )}
                    {a.status === "accepted" && (
                      <Button size="sm" onClick={() => updateDelivery(ord.id, "out_for_delivery")}>
                        Picked Up &amp; Out for Delivery
                      </Button>
                    )}
                    {codDue > 0 && a.status !== "delivered" && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={async () => {
                          try {
                            const payRes = await recordOrderPayment({
                              orderId: ord.id,
                              paymentMethod: "cod",
                              amount: codDue,
                              notes: "Collected by delivery partner",
                            });
                            if (!payRes?.auto_delivered) {
                              if (!isSupabaseConfigured) {
                                demoStore.updateDelivery(ord.id, "delivered");
                              } else {
                                const { error: delErr } = await supabase.rpc(
                                  "update_delivery_status",
                                  {
                                    p_order_id: ord.id,
                                    p_status: "delivered",
                                  },
                                );
                                if (delErr) throw delErr;
                              }
                            }
                            toast.success("COD cash collected & order marked Delivered!");
                            queryClient.invalidateQueries({
                              queryKey: ["agent_assignments", agent.id],
                            });
                            queryClient.invalidateQueries({ queryKey: ["agent_self", user?.id] });
                            queryClient.invalidateQueries({ queryKey: ["orders"] });
                          } catch (err) {
                            toast.error((err as Error).message || "Could not record COD payment");
                          }
                        }}
                      >
                        Collect COD &amp; Mark Delivered ({formatCurrency(codDue, settings.currency_symbol, settings.currency_code)})
                      </Button>
                    )}
                    {a.status === "out_for_delivery" && (
                      <Button
                        size="sm"
                        className="bg-emerald-600 hover:bg-emerald-700"
                        onClick={() => updateDelivery(ord.id, "delivered")}
                      >
                        Mark Delivered
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })
        )}
      </div>
    </div>
  );
}
