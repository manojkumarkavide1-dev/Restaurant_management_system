import React, { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Shield, UserCheck, UserX } from "lucide-react";
import { toast } from "sonner";
import {
  getPrimaryStaffRole,
  STAFF_ROLE_LABELS,
  STAFF_ROLE_ORDER,
} from "@/constants/staffRoles";
import { useAuth } from "@/context/AuthContext";
import { useBranding } from "@/context/BrandingContext";
import { isSupabaseConfigured, supabase } from "@/services/supabase";
import {
  fetchStaffDirectory,
  provisionStaffOrAgentAccount,
  setStaffMemberActive,
} from "@/services/api";
import { formatDateTime } from "@/utils/formatters";
import type { AppRole, StaffMemberRecord } from "@/types/domain";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Label } from "@/components/ui/input";
import { Select, Switch } from "@/components/ui/controls";

export function StaffManagementPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [creatingStaff, setCreatingStaff] = useState(false);
  const [togglingKey, setTogglingKey] = useState<string | null>(null);
  const [form, setForm] = useState({
    full_name: "",
    email: "",
    mobile: "",
    password: "",
    role: "cashier" as AppRole,
    shift_name: "Morning",
    designation: STAFF_ROLE_LABELS.cashier,
  });

  const {
    data: staffRows = [],
    isLoading,
    isError,
    error,
  } = useQuery({
    queryKey: ["staff_directory"],
    queryFn: fetchStaffDirectory,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const channel = supabase
      .channel("staff-directory-realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "staff" },
        () => queryClient.invalidateQueries({ queryKey: ["staff_directory"] }),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "profiles" },
        () => queryClient.invalidateQueries({ queryKey: ["staff_directory"] }),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "user_roles" },
        () => queryClient.invalidateQueries({ queryKey: ["staff_directory"] }),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "delivery_agents" },
        () => queryClient.invalidateQueries({ queryKey: ["staff_directory"] }),
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [queryClient]);

  const { activeStaff, inactiveStaff, inactiveByRole } = useMemo(() => {
    const active = staffRows.filter((m) => m.is_active);
    const inactive = staffRows.filter((m) => !m.is_active);
    const grouped = STAFF_ROLE_ORDER.map((role) => ({
      role,
      label: STAFF_ROLE_LABELS[role],
      members: inactive.filter((m) => getPrimaryStaffRole(m.roles) === role),
    })).filter((g) => g.members.length > 0);
    return {
      activeStaff: active,
      inactiveStaff: inactive,
      inactiveByRole: grouped,
    };
  }, [staffRows]);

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
        designation: STAFF_ROLE_LABELS.cashier,
      });
      queryClient.invalidateQueries({ queryKey: ["staff_directory"] });
      queryClient.invalidateQueries({ queryKey: ["delivery_agents"] });
      queryClient.invalidateQueries({ queryKey: ["profiles"] });
    } catch (err) {
      toast.error((err as Error).message || "Failed to provision staff account");
    } finally {
      setCreatingStaff(false);
    }
  };

  const handleToggleActive = async (member: StaffMemberRecord, nextActive: boolean) => {
    setTogglingKey(member.key);
    try {
      await setStaffMemberActive(member, nextActive);
      toast.success(
        `${member.full_name} marked ${nextActive ? "active" : "inactive"}`,
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["staff_directory"] }),
        queryClient.invalidateQueries({ queryKey: ["delivery_agents"] }),
      ]);
    } catch (err) {
      toast.error((err as Error).message || "Failed to update staff status");
    } finally {
      setTogglingKey(null);
    }
  };

  const renderStaffRow = (member: StaffMemberRecord) => {
    const isSelf = Boolean(member.user_id && user?.id && member.user_id === user.id);
    return (
      <div
        key={member.key}
        className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 text-sm ${
          member.is_active ? "bg-card" : "bg-muted/30"
        }`}
      >
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2 font-semibold">
            <span>
              {member.full_name}
              {member.employee_code ? ` (${member.employee_code})` : ""}
            </span>
            <Badge variant={member.is_active ? "success" : "destructive"}>
              {member.is_active ? "Active" : "Inactive"}
            </Badge>
          </div>
          <div className="text-xs text-muted-foreground">
            {member.email || "No email"}
            {member.mobile ? ` • ${member.mobile}` : ""}
            {` • Shift: ${member.shift_name} • ${member.designation}`}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex flex-wrap gap-1.5">
            {member.roles.map((r) => (
              <Badge key={r} variant="secondary" className="uppercase">
                {STAFF_ROLE_LABELS[r] ?? r.replace(/_/g, " ")}
              </Badge>
            ))}
          </div>

          <label
            className="flex items-center gap-2 text-xs font-medium"
            title={
              isSelf && member.is_active
                ? "Cannot deactivate your currently signed-in account"
                : member.is_active
                  ? "Deactivate staff member"
                  : "Activate staff member"
            }
          >
            <Switch
              checked={member.is_active}
              disabled={togglingKey === member.key || (isSelf && member.is_active)}
              onCheckedChange={(checked) => handleToggleActive(member, checked)}
              aria-label={`Toggle active status for ${member.full_name}`}
            />
            <span className="text-muted-foreground">
              {member.is_active ? "Active" : "Inactive"}
            </span>
          </label>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Staff &amp; Role Management</h1>
          <p className="text-xs text-muted-foreground">
            Super Admin controls for creating staff accounts and RBAC permissions. Staff automatically mark Active when signing in with their assigned email, and can also be switched manually below.
          </p>
        </div>
        <Button onClick={() => setShowCreate(true)}>
          <Plus className="mr-1.5 h-4 w-4" /> Add Staff Member
        </Button>
      </div>

      {isError ? (
        <Card className="border-destructive/40 bg-destructive/5">
          <CardContent className="py-6 text-sm text-destructive">
            Failed to load staff directory: {(error as Error)?.message || "Unknown error"}
          </CardContent>
        </Card>
      ) : null}

      {/* Top Section: Active Staff Members */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between text-base">
            <span className="flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-emerald-600" />
              Active Staff Members ({activeStaff.length})
            </span>
            <Badge variant="outline" className="text-xs font-normal">
              <Shield className="mr-1 h-3 w-3 text-primary" /> Shown on Top
            </Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {isLoading ? (
            <div className="py-4 text-xs text-muted-foreground">Loading staff members...</div>
          ) : activeStaff.length === 0 ? (
            <div className="py-6 text-center text-xs text-muted-foreground">
              No active staff members found.
            </div>
          ) : (
            activeStaff.map(renderStaffRow)
          )}
        </CardContent>
      </Card>

      {/* Bottom Section: Inactive Staff Members grouped role-wise */}
      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
            <span className="flex items-center gap-2">
              <UserX className="h-4 w-4 text-muted-foreground" />
              Inactive Staff Members — Role Wise ({inactiveStaff.length})
            </span>
            {inactiveByRole.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {inactiveByRole.map((g) => (
                  <Badge key={g.role} variant="outline" className="text-[11px] font-medium">
                    {g.label}: {g.members.length}
                  </Badge>
                ))}
              </div>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          {inactiveStaff.length === 0 ? (
            <div className="py-6 text-center text-xs text-muted-foreground">
              No inactive staff members. Deactivated staff will appear here organized by role.
            </div>
          ) : (
            inactiveByRole.map((group) => (
              <div key={group.role} className="space-y-2.5">
                <div className="flex items-center justify-between border-b pb-1.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    {group.label} ({group.members.length})
                  </h3>
                </div>
                <div className="space-y-2.5">{group.members.map(renderStaffRow)}</div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {showCreate && (
        <Dialog open onOpenChange={() => setShowCreate(false)}>
          <DialogContent>
            <DialogHeader><DialogTitle>Create Staff Account</DialogTitle></DialogHeader>
            <form onSubmit={handleCreateStaff} className="space-y-3 text-sm">
              <div>
                <Label htmlFor="staff-full-name">Full Name</Label>
                <Input
                  id="staff-full-name"
                  required
                  value={form.full_name}
                  onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label htmlFor="staff-email">Email</Label>
                  <Input
                    id="staff-email"
                    type="email"
                    required
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="staff-mobile">Mobile</Label>
                  <Input
                    id="staff-mobile"
                    value={form.mobile}
                    onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label htmlFor="staff-role">Role</Label>
                  <Select
                    id="staff-role"
                    value={form.role}
                    onChange={(e) => {
                      const nextRole = e.target.value as AppRole;
                      setForm({
                        ...form,
                        role: nextRole,
                        designation: STAFF_ROLE_LABELS[nextRole] ?? form.designation,
                      });
                    }}
                  >
                    <option value="admin">Admin</option>
                    <option value="cashier">Cashier</option>
                    <option value="kitchen_staff">Kitchen Staff</option>
                    <option value="delivery_agent">Delivery Agent</option>
                    <option value="super_admin">Super Admin</option>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="staff-shift">Shift</Label>
                  <Input
                    id="staff-shift"
                    value={form.shift_name}
                    onChange={(e) => setForm({ ...form, shift_name: e.target.value })}
                  />
                </div>
              </div>
              <div>
                <Label htmlFor="staff-designation">Designation</Label>
                <Input
                  id="staff-designation"
                  value={form.designation}
                  onChange={(e) => setForm({ ...form, designation: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="staff-password">Password</Label>
                <Input
                  id="staff-password"
                  type="password"
                  required
                  minLength={6}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                />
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
