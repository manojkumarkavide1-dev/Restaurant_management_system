import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Truck } from "lucide-react";
import { toast } from "sonner";
import { demoStore } from "@/services/demoStore";
import { fetchDeliveryAgents, fetchOrders, provisionStaffOrAgentAccount } from "@/services/api";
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
  const queryClient = useQueryClient();
  const [showAddAgent, setShowAddAgent] = useState(false);
  const [creatingAgent, setCreatingAgent] = useState(false);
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
    toast.success("Delivery agent assigned");
    queryClient.invalidateQueries({ queryKey: ["orders"] });
  };

  const handleCreateAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingAgent(true);
    try {
      const result = await provisionStaffOrAgentAccount({
        role: "delivery_agent",
        ...newAgent,
      });
      toast.success(
        result.email_confirmed
          ? "Delivery agent account created!"
          : "Delivery agent created! Ask them to verify their email link once before logging in.",
      );
      setShowAddAgent(false);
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
              <div className="text-xs text-muted-foreground">
                {ag.mobile} • {ag.vehicle_type.toUpperCase()} ({ag.vehicle_registration || "N/A"})
              </div>
              <div className="flex items-center justify-between border-t pt-2 text-xs">
                <span>Completed: {ag.total_deliveries}</span>
                <label className="flex items-center gap-1.5">
                  <span>Active</span>
                  <Switch
                    checked={ag.is_active}
                    onCheckedChange={async (v) => {
                      await supabase
                        .from("delivery_agents")
                        .update({ is_active: v })
                        .eq("id", ag.id);
                      queryClient.invalidateQueries({ queryKey: ["delivery_agents"] });
                    }}
                  />
                </label>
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

                <div className="flex items-center gap-2">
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
                  <Label>Email</Label>
                  <Input
                    type="email"
                    required
                    value={newAgent.email}
                    onChange={(e) => setNewAgent({ ...newAgent, email: e.target.value })}
                  />
                </div>
              </div>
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
