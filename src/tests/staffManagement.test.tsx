import type { ReactNode } from "react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

beforeAll(() => {
  if (!globalThis.ResizeObserver) {
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

vi.mock("@/services/supabase", () => ({
  isSupabaseConfigured: false,
  createIsolatedAuthClient: () => ({}),
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: null } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
    channel: () => ({
      on: function () {
        return this;
      },
      subscribe: () => ({}),
    }),
    removeChannel: async () => {},
  },
}));

import { AuthProvider } from "@/context/AuthContext";
import { BrandingProvider } from "@/context/BrandingContext";
import { demoStore } from "@/services/demoStore";
import { StaffManagementPage } from "@/features/admin/staff/StaffAndAuditPages";

function renderStaffPage(ui: ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <BrandingProvider>{ui}</BrandingProvider>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe("Staff & Role Management", () => {
  it("shows newly added staff members in Active Staff Members on top and moves deactivated staff to role-wise inactive sections", async () => {
    localStorage.clear();
    renderStaffPage(<StaffManagementPage />);

    // Existing active staff members appear under Active Staff Members on top
    expect(await screen.findByText(/Kavida Admin/i)).toBeInTheDocument();
    expect(screen.getByText(/Karthik Rao/i)).toBeInTheDocument();

    // Add a new Cashier staff member
    fireEvent.click(screen.getByRole("button", { name: /add staff member/i }));
    const dialog = await screen.findByRole("dialog");

    fireEvent.change(within(dialog).getByLabelText("Full Name"), {
      target: { value: "Priya Cashier" },
    });
    fireEvent.change(within(dialog).getByLabelText("Email"), {
      target: { value: "priya.cashier@spice.test" },
    });
    fireEvent.change(within(dialog).getByLabelText("Mobile"), {
      target: { value: "9876501111" },
    });
    fireEvent.change(within(dialog).getByLabelText("Role"), {
      target: { value: "cashier" },
    });
    fireEvent.change(within(dialog).getByLabelText("Password"), {
      target: { value: "secret123" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: /provision staff account/i }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    // Newly added active staff member is visible inside Active Staff Members
    expect(await screen.findByText(/Priya Cashier/i)).toBeInTheDocument();
    expect(screen.getByText(/Active Staff Members \(7\)/i)).toBeInTheDocument();

    // Toggle Priya Cashier inactive -> stays visible under Inactive Staff Members grouped under Cashier
    const priyaSwitch = screen.getByLabelText(/Toggle active status for Priya Cashier/i);
    fireEvent.click(priyaSwitch);

    expect(await screen.findByText(/Inactive Staff Members — Role Wise \(1\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Active Staff Members \(6\)/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Cashier \(1\)/i })).toBeInTheDocument();

    // Also add and deactivate a Kitchen Staff member -> verify separate role-wise group under Inactive
    fireEvent.click(screen.getByRole("button", { name: /add staff member/i }));
    const kDialog = await screen.findByRole("dialog");
    fireEvent.change(within(kDialog).getByLabelText("Full Name"), {
      target: { value: "Vikram Chef" },
    });
    fireEvent.change(within(kDialog).getByLabelText("Email"), {
      target: { value: "vikram.chef@spice.test" },
    });
    fireEvent.change(within(kDialog).getByLabelText("Role"), {
      target: { value: "kitchen_staff" },
    });
    fireEvent.change(within(kDialog).getByLabelText("Password"), {
      target: { value: "secret123" },
    });
    fireEvent.click(within(kDialog).getByRole("button", { name: /provision staff account/i }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(await screen.findByText(/Vikram Chef/i)).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText(/Toggle active status for Vikram Chef/i));
    expect(await screen.findByText(/Inactive Staff Members — Role Wise \(2\)/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Kitchen Staff \(1\)/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Cashier \(1\)/i })).toBeInTheDocument();

    // Re-activating Priya moves her back to Active Staff Members on top
    fireEvent.click(screen.getByLabelText(/Toggle active status for Priya Cashier/i));
    expect(await screen.findByText(/Inactive Staff Members — Role Wise \(1\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Active Staff Members \(7\)/i)).toBeInTheDocument();
    cleanup();

    // Signing in via the inactive Kitchen Staff member's email auto-activates them while preserving other manual flags
    const loginResult = demoStore.loginWithEmail("vikram.chef@spice.test", "secret123");
    expect(loginResult.roles).toEqual(["kitchen_staff"]);
    expect(loginResult.profile.is_active).toBe(true);

    renderStaffPage(<StaffManagementPage />);
    expect(await screen.findByText(/Active Staff Members \(8\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Inactive Staff Members — Role Wise \(0\)/i)).toBeInTheDocument();
    cleanup();
  }, 15000);
});
