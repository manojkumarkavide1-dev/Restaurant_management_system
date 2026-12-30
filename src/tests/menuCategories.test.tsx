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
import { CartProvider } from "@/context/CartContext";
import { demoStore } from "@/services/demoStore";
import { MenuManagementPage } from "@/features/admin/menu/MenuManagementPage";
import { MenuCatalog } from "@/features/customer/MenuCatalog";

function renderWithProviders(ui: ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <BrandingProvider>
          <CartProvider>{ui}</CartProvider>
        </BrandingProvider>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe("Food Category Selection & Display", () => {
  it("renders Category beside Food Name with all 10 categories and routes new dishes into the chosen category", async () => {
    renderWithProviders(<MenuManagementPage />);

    const addBtn = await screen.findByRole("button", { name: /add food item/i });
    fireEvent.click(addBtn);

    const dialog = await screen.findByRole("dialog");
    const nameInput = within(dialog).getByLabelText("Food Name");
    const categorySelect = within(dialog).getByLabelText("Category") as HTMLSelectElement;

    const optionLabels = Array.from(categorySelect.options).map((o) => o.textContent);
    expect(optionLabels).toEqual([
      "Select category...",
      "Starters",
      "Main Course",
      "Biryani",
      "Rice Items",
      "Chinese",
      "Indian Cuisine",
      "Desserts",
      "Beverages",
      "Snacks",
      "General",
    ]);

    fireEvent.change(nameInput, { target: { value: "Royal Chicken Biriyani" } });
    fireEvent.change(categorySelect, { target: { value: "cat-3" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /save dish/i }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    const startersFilter = await screen.findByRole("button", { name: /^Starters \(/i });
    fireEvent.click(startersFilter);
    expect(screen.queryByText("Royal Chicken Biriyani")).not.toBeInTheDocument();

    const biryaniFilter = await screen.findByRole("button", { name: /^Biryani \(/i });
    fireEvent.click(biryaniFilter);
    expect(await screen.findAllByText("Royal Chicken Biriyani")).not.toHaveLength(0);
    cleanup();
  }, 15000);

  it("displays the dish visibly with its category badge and shows it in its respective category on the public menu", async () => {
    if (!demoStore.foods.some((f) => f.name === "Royal Chicken Biriyani")) {
      demoStore.saveFoodItem({
        name: "Royal Chicken Biriyani",
        category_id: "cat-3",
        dietary_type: "non_veg",
        current_price: 260,
      });
    }
    renderWithProviders(<MenuCatalog />);

    const biryaniTab = await screen.findByRole("button", { name: "Biryani" });
    expect(await screen.findByRole("button", { name: "General" })).toBeInTheDocument();

    fireEvent.click(biryaniTab);
    expect(await screen.findByText("Royal Chicken Biriyani")).toBeInTheDocument();
    expect(screen.getAllByText("Biryani").length).toBeGreaterThanOrEqual(2);

    fireEvent.click(screen.getByRole("button", { name: "Starters" }));
    expect(screen.queryByText("Royal Chicken Biriyani")).not.toBeInTheDocument();
    cleanup();
  });
});
