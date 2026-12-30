import type { AppRole } from "@/types/domain";

export const STAFF_ROLE_ORDER: AppRole[] = [
  "super_admin",
  "admin",
  "cashier",
  "kitchen_staff",
  "delivery_agent",
];

export const STAFF_ROLE_LABELS: Record<AppRole, string> = {
  super_admin: "Super Admin",
  admin: "Admin",
  cashier: "Cashier",
  kitchen_staff: "Kitchen Staff",
  delivery_agent: "Delivery Agent",
  customer: "Customer",
};

export function getPrimaryStaffRole(roles: AppRole[]): AppRole {
  for (const role of STAFF_ROLE_ORDER) {
    if (roles.includes(role)) return role;
  }
  return roles[0] ?? "cashier";
}
