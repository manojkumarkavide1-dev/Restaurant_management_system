import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Shield } from "lucide-react";
import { toast } from "sonner";
import { isSupabaseConfigured, supabase } from "@/services/supabase";
import { provisionStaffOrAgentAccount } from "@/services/api";
import { useBranding } from "@/context/BrandingContext";
import { formatDateTime } from "@/utils/formatters";
import type { AppRole } from "@/types/domain";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Label } from "@/components/ui/input";
import { Select } from "@/components/ui/controls";

export function StaffManagementPage() {
  const queryClient = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [creatingStaff, setCreatingStaff] = useState(false);
  const [form, setForm] = useState({
    full_name: "",
    email: "",
    mobile: "",
    password: "",
    role: "cashier" as AppRole,
    shift_name: "Morning",
    designation: "Cashier",
  });

  const { data: staffRows = [] } = useQuery({
    queryKey: ["staff_directory"],
    queryFn: async () => {
      if (!isSupabaseConfigured) {
        return [
          {
            id: "stf-1",
            employee_code: "EMP-001",
            shift_name: "General",
            designation: "Super Admin",
            profiles: { id: "demo-superadmin-1", full_name: "Kavida Admin", email: "superadmin@spiceandember.demo", mobile: "+91 98765 00001", user_roles: [{ role: "super_admin" }] },
          },
          {
            id: "stf-2",
            employee_code: "EMP-002",
            shift_name: "Morning",
            designation: "Cashier",
            profiles: { id: "demo-cashier-1", full_name: "Karthik Rao", email: "cashier@spiceandember.demo", mobile: "+91 98765 00003", user_roles: [{ role: "cashier" }] },
          },
          {
            id: "stf-3",
            employee_code: "EMP-003",
            shift_name: "Morning",
            designation: "Head Chef",
            profiles: { id: "demo-kitchen-1", full_name: "Chef Arjun", email: "chef@spiceandember.demo", mobile: "+91 98765 00004", user_roles: [{ role: "kitchen_staff" }] },
          },
        ];
      }
      const { data } = await supabase
        .from("staff")
        .select("*, profiles(id, full_name, email, mobile, user_roles(role))")
        .order("created_at", { ascending: false });
      return data ?? [];
    },
  });

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingStaff(true);
    try {
      const result = await provisionStaffOrAgentAccount({
        ...form,
      });
      toast.success(
        result.email_confirmed
          ? "Staff account created and role assigned"
          : "Staff account created! Have them verify their email link once before logging in.",
      );
      setShowCreate(false);
      setForm({
        full_name: "",
        email: "",
        mobile: "",
        password: "",
        role: "cashier",
        shift_name: "Morning",
        designation: "Cashier",
      });
      queryClient.invalidateQueries({ queryKey: ["staff_directory"] });
    } catch (err) {
      toast.error((err as Error).message || "Failed to provision staff account");
    } finally {
      setCreatingStaff(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Staff &amp; Role Management</h1>
          <p className="text-xs text-muted-foreground">
            Super Admin controls for creating staff accounts and assigning RBAC permissions.
          </p>
        </div>
        <Button onClick={() => setShowCreate(true)}>
          <Plus className="mr-1.5 h-4 w-4" /> Add Staff Member
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Shield className="h-4 w-4 text-primary" /> Active Staff Members
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {staffRows.map((row: Record<string, unknown>) => {
            const prof = row.profiles as {
              id: string;
              full_name: string;
              email: string;
              mobile: string;
              user_roles?: Array<{ role: string }>;
            } | null;
            return (
              <div key={String(row.id)} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 text-sm">
                <div>
                  <div className="font-semibold">
                    {prof?.full_name} ({String(row.employee_code)})
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {prof?.email} • Shift: {String(row.shift_name)} • {String(row.designation)}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(prof?.user_roles ?? []).map((r) => (
                    <Badge key={r.role} variant="secondary" className="uppercase">
                      {r.role.replace(/_/g, " ")}
                    </Badge>
                  ))}
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      {showCreate && (
        <Dialog open onOpenChange={() => setShowCreate(false)}>
          <DialogContent>
            <DialogHeader><DialogTitle>Create Staff Account</DialogTitle></DialogHeader>
            <form onSubmit={handleCreateStaff} className="space-y-3 text-sm">
              <div>
                <Label>Full Name</Label>
                <Input required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label>Email</Label>
                  <Input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
                </div>
                <div>
                  <Label>Mobile</Label>
                  <Input value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label>Role</Label>
                  <Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as AppRole })}>
                    <option value="admin">Admin</option>
                    <option value="cashier">Cashier</option>
                    <option value="kitchen_staff">Kitchen Staff</option>
                    <option value="delivery_agent">Delivery Agent</option>
                    <option value="super_admin">Super Admin</option>
                  </Select>
                </div>
                <div>
                  <Label>Shift</Label>
                  <Input value={form.shift_name} onChange={(e) => setForm({ ...form, shift_name: e.target.value })} />
                </div>
              </div>
              <div>
                <Label>Password</Label>
                <Input type="password" required minLength={6} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
              </div>
              <Button type="submit" className="w-full" disabled={creatingStaff}>
                {creatingStaff ? "Provisioning..." : "Provision Staff Account"}
              </Button>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

export function AuditLogsPage() {
  const { settings } = useBranding();
  const { data: logs = [] } = useQuery({
    queryKey: ["audit_logs"],
    queryFn: async () => {
      if (!isSupabaseConfigured) {
        return [
          {
            id: "log-1",
            created_at: new Date().toISOString(),
            actor_role: "cashier",
            action: "pos_order_created",
            entity_type: "orders",
            after_data: { order_number: "ORD-20261224-0002", total: 677.25 },
            profiles: { full_name: "Karthik Rao" },
          },
        ];
      }
      const { data } = await supabase
        .from("audit_logs")
        .select("*, profiles(full_name)")
        .order("created_at", { ascending: false })
        .limit(100);
      return data ?? [];
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Security &amp; Operations Audit Logs</h1>
        <p className="text-xs text-muted-foreground">
          Immutable log of sensitive administrative actions, role updates, POS orders, and refunds.
        </p>
      </div>
      <Card>
        <CardContent className="overflow-x-auto pt-4">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th className="py-2 pr-3">Timestamp</th>
                <th className="py-2 pr-3">Actor</th>
                <th className="py-2 pr-3">Role</th>
                <th className="py-2 pr-3">Action</th>
                <th className="py-2 pr-3">Entity</th>
                <th className="py-2">Details</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((log: Record<string, unknown>) => (
                <tr key={String(log.id)} className="border-b last:border-none">
                  <td className="py-2 pr-3">{formatDateTime(String(log.created_at), settings.timezone)}</td>
                  <td className="py-2 pr-3 font-medium">
                    {(log.profiles as { full_name?: string } | null)?.full_name ?? "System"}
                  </td>
                  <td className="py-2 pr-3 uppercase">{String(log.actor_role)}</td>
                  <td className="py-2 pr-3 font-semibold">{String(log.action)}</td>
                  <td className="py-2 pr-3">{String(log.entity_type)}</td>
                  <td className="py-2 font-mono text-[10px]">
                    {JSON.stringify(log.after_data ?? {})}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
