import React, { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2, Truck } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { demoStore } from "@/services/demoStore";
import {
  deleteClosedOrder,
  deleteDeliveryAgent,
  fetchDeliveryAgents,
  fetchOrders,
  provisionStaffOrAgentAccount,
  transitionOrderStatus,
} from "@/services/api";
import { isSupabaseConfigured, supabase } from "@/services/supabase";
import { useBranding } from "@/context/BrandingContext";
import { formatCurrency } from "@/utils/formatters";
import { OrderStatusBadge } from "@/components/shared/StatusIndicators";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Label } from "@/components/ui/input";
import { Select, Switch } from "@/components/ui/controls";

export function DeliveryManagementPage() {
  const { settings } = useBranding();
  const { hasAnyRole } = useAuth();
  const canDeleteOrders = hasAnyRole(["super_admin", "admin"]);
  const queryClient = useQueryClient();
  const [showAddAgent, setShowAddAgent] = useState(false);
  const [creatingAgent, setCreatingAgent] = useState(false);
  const [createLogin, setCreateLogin] = useState(true);
  const [newAgent, setNewAgent] = useState({
    full_name: "",
    email: "",
    mobile: "",
    password: "",
    vehicle_type: "bike",
    vehicle_registration: "",
  });

  const { data: agents = [] } = useQuery({
    queryKey: ["delivery_agents"],
    queryFn: fetchDeliveryAgents,
  });

  const { data: orders = [] } = useQuery({
    queryKey: ["orders", "delivery_admin"],
    queryFn: () => fetchOrders({ limit: 150 }),
  });

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const ch = supabase
      .channel("delivery-admin-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, () => {
        queryClient.invalidateQueries({ queryKey: ["orders"] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "delivery_assignments" }, () => {
        queryClient.invalidateQueries({ queryKey: ["orders"] });
      })
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [queryClient]);

  const deliveryOrders = orders.filter((o) => o.order_type === "delivery");

  const handleAssignAgent = async (orderId: string, agentId: string) => {
    if (!agentId) return;
    if (!isSupabaseConfigured) {
      demoStore.assignAgent(orderId, agentId);
      toast.success("Delivery agent assigned (Preview)");
      queryClient.invalidateQueries({ queryKey: ["orders"] });
      return;
    }
    const { error } = await supabase.rpc("assign_delivery_agent", {
      p_order_id: orderId,
      p_agent_id: agentId,
    });
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Delivery agent assigned — order marked Out for Delivery!");
    queryClient.invalidateQueries({ queryKey: ["orders"] });
    queryClient.invalidateQueries({ queryKey: ["kitchen_orders"] });
  };

  const handleMarkDelivered = async (orderId: string, orderNumber: string) => {
    try {
      await transitionOrderStatus(orderId, "delivered", "Marked delivered by restaurant admin");
      toast.success(`${orderNumber} marked Delivered`);
      queryClient.invalidateQueries({ queryKey: ["orders"] });
      queryClient.invalidateQueries({ queryKey: ["delivery_agents"] });
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const handleCreateAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingAgent(true);
    try {
      const result = await provisionStaffOrAgentAccount({
        role: "delivery_agent",
        create_login: createLogin,
        ...newAgent,
      });
      toast.success(
        result.dispatch_only
          ? "Delivery agent added in Dispatch Mode (ready for order assignment)!"
          : result.email_confirmed
            ? "Delivery agent account created!"
            : "Delivery agent created! Ask them to verify their email link once before logging in.",
      );
      setShowAddAgent(false);
      setCreateLogin(true);
      setNewAgent({
        full_name: "",
        email: "",
        mobile: "",
        password: "",
        vehicle_type: "bike",
        vehicle_registration: "",
      });
      queryClient.invalidateQueries({ queryKey: ["delivery_agents"] });
    } catch (err) {
      toast.error((err as Error).message || "Failed to add delivery agent");
    } finally {
      setCreatingAgent(false);
    }
  };

  const handleDeleteOrder = async (orderId: string, orderNumber: string) => {
    if (!window.confirm(`Delete order ${orderNumber}? This action cannot be undone.`)) return;
    try {
      await deleteClosedOrder(orderId);
      toast.success(`Order ${orderNumber} deleted`);
      queryClient.invalidateQueries({ queryKey: ["orders"] });
      queryClient.invalidateQueries({ queryKey: ["analytics"] });
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const handleDeleteAgent = async (agentId: string, fullName: string) => {
    if (
      !window.confirm(
        `Delete delivery agent "${fullName}"? Past completed order records will be preserved.`,
      )
    ) {
      return;
    }
    try {
      await deleteDeliveryAgent(agentId);
      toast.success(`Delivery agent "${fullName}" deleted`);
      queryClient.invalidateQueries({ queryKey: ["delivery_agents"] });
      queryClient.invalidateQueries({ queryKey: ["orders"] });
    } catch (err) {
      toast.error((err as Error).message || "Could not delete delivery agent");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Delivery Management</h1>
          <p className="text-xs text-muted-foreground">
            Manage delivery fleet, check live availability, and assign or reassign delivery orders.
          </p>
        </div>
        <Button onClick={() => setShowAddAgent(true)}>
          <Plus className="mr-1.5 h-4 w-4" /> Add Delivery Agent
        </Button>
      </div>

      {/* Agents Fleet */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {agents.map((ag) => (
          <Card key={ag.id}>
            <CardContent className="space-y-2 p-4">
              <div className="flex items-center justify-between">
                <div className="font-semibold">{ag.full_name}</div>
                <div className="flex items-center gap-1.5">
                  {!ag.user_id && (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                      Dispatch Only
                    </span>
                  )}
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      ag.is_available && ag.is_active
                        ? "bg-emerald-100 text-emerald-700"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {ag.is_available ? "Online" : "Offline"}
                  </span>
                </div>
              </div>
              <div className="text-xs text-muted-foreground">
                {ag.mobile} • {ag.vehicle_type.toUpperCase()} ({ag.vehicle_registration || "N/A"})
              </div>
              <div className="flex items-center justify-between border-t pt-2 text-xs">
                <span>Completed: {ag.total_deliveries}</span>
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-1.5">
                    <span>Active</span>
                    <Switch
                      checked={ag.is_active}
                      onCheckedChange={async (v) => {
                        if (!isSupabaseConfigured) {
                          demoStore.agents = demoStore.agents.map((item) =>
                            item.id === ag.id ? { ...item, is_active: v } : item,
                          );
                          queryClient.invalidateQueries({ queryKey: ["delivery_agents"] });
                          return;
                        }
                        await supabase
                          .from("delivery_agents")
                          .update({ is_active: v })
                          .eq("id", ag.id);
                        queryClient.invalidateQueries({ queryKey: ["delivery_agents"] });
                      }}
                    />
                  </label>
                  {canDeleteOrders && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-destructive hover:bg-destructive/10 hover:text-destructive"
                      title={`Delete ${ag.full_name}`}
                      onClick={() => handleDeleteAgent(ag.id, ag.full_name)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Delivery Orders Queue */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Truck className="h-4 w-4" /> Delivery Orders ({deliveryOrders.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {deliveryOrders.map((ord) => {
            const assign = ord.delivery_assignments?.[0];
            const isClosedOrder = ["delivered", "picked_up", "cancelled"].includes(
              ord.order_status,
            );
            return (
              <div
                key={ord.id}
                className="flex flex-col gap-3 rounded-xl border p-3.5 md:flex-row md:items-center md:justify-between"
              >
                <div className="space-y-1 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm">{ord.order_number}</span>
                    <OrderStatusBadge status={ord.order_status} />
                  </div>
                  <div>
                    {ord.guest_name} ({ord.guest_phone}) •{" "}
                    {ord.delivery_address_snapshot?.address_line},{" "}
                    {ord.delivery_address_snapshot?.city}
                  </div>
                  <div className="font-semibold text-primary">
                    {formatCurrency(ord.total_amount, settings.currency_symbol, settings.currency_code)}{" "}
                    ({ord.payment_method.toUpperCase()} - {ord.payment_status})
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {!isClosedOrder && (
                    <Select
                      className="w-56 text-xs"
                      value={assign?.delivery_agents?.id ?? ""}
                      onChange={(e) => handleAssignAgent(ord.id, e.target.value)}
                    >
                      <option value="">Assign delivery agent...</option>
                      {agents
                        .filter((a) => a.is_active)
                        .map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.full_name} ({a.is_available ? "Online" : "Offline"})
                          </option>
                        ))}
                    </Select>
                  )}
                  {ord.order_status === "out_for_delivery" && (
                    <Button
                      size="sm"
                      className="bg-emerald-600 hover:bg-emerald-700"
                      onClick={() => handleMarkDelivered(ord.id, ord.order_number)}
                    >
                      Mark Delivered
                    </Button>
                  )}
                  {canDeleteOrders &&
                    (isClosedOrder || ord.order_status === "completed") && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-destructive border-destructive/40 hover:bg-destructive/10"
                      onClick={() => handleDeleteOrder(ord.id, ord.order_number)}
                    >
                      <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Delete
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      {showAddAgent && (
        <Dialog open onOpenChange={() => setShowAddAgent(false)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Create Delivery Agent Account</DialogTitle>
            </DialogHeader>
            <form onSubmit={handleCreateAgent} className="space-y-3 text-sm">
              <div>
                <Label>Full Name</Label>
                <Input
                  required
                  value={newAgent.full_name}
                  onChange={(e) => setNewAgent({ ...newAgent, full_name: e.target.value })}
                />
              </div>
              <div className="flex items-center justify-between rounded-lg border bg-muted/40 px-3 py-2 text-xs">
                <div>
                  <div className="font-medium">Create Delivery Portal Login</div>
                  <div className="text-[11px] text-muted-foreground">
                    Turn off to add multiple fleet drivers quickly without Email/Password
                  </div>
                </div>
                <Switch checked={createLogin} onCheckedChange={setCreateLogin} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label>Mobile</Label>
                  <Input
                    required
                    value={newAgent.mobile}
                    onChange={(e) => setNewAgent({ ...newAgent, mobile: e.target.value })}
                  />
                </div>
                <div>
                  <Label>{createLogin ? "Email" : "Email (Optional)"}</Label>
                  <Input
                    type="email"
                    required={createLogin}
                    value={newAgent.email}
                    onChange={(e) => setNewAgent({ ...newAgent, email: e.target.value })}
                  />
                </div>
              </div>
              {createLogin && (
                <div>
                  <Label>Temporary Password</Label>
                  <Input
                    type="password"
                    required
                    minLength={6}
                    value={newAgent.password}
                    onChange={(e) => setNewAgent({ ...newAgent, password: e.target.value })}
                  />
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label>Vehicle Type</Label>
                  <Select
                    value={newAgent.vehicle_type}
                    onChange={(e) => setNewAgent({ ...newAgent, vehicle_type: e.target.value })}
                  >
                    <option value="bike">Bike</option>
                    <option value="scooter">Scooter</option>
                    <option value="car">Car</option>
                    <option value="bicycle">Bicycle</option>
                  </Select>
                </div>
                <div>
                  <Label>Vehicle Registration #</Label>
                  <Input
                    value={newAgent.vehicle_registration}
                    onChange={(e) =>
                      setNewAgent({ ...newAgent, vehicle_registration: e.target.value })
                    }
                  />
                </div>
              </div>
              <Button type="submit" className="w-full" disabled={creatingAgent}>
                {creatingAgent ? "Creating Agent..." : "Create Agent"}
              </Button>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
