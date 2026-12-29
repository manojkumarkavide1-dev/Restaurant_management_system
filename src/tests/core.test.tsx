import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { VegIndicator } from "@/components/shared/StatusIndicators";
import { STANDARD_CATEGORIES } from "@/constants/menuCategories";
import { demoStore } from "@/services/demoStore";
import type { RestaurantSettings } from "@/types/domain";
import { formatCurrency, getLocalDateString } from "@/utils/formatters";
import { couponSchema, foodItemSchema, loginSchema } from "@/utils/validators";

describe("Core UI & Utility Validation", () => {
  it("renders Veg, Non-Veg, and Egg indicators cleanly", () => {
    render(
      <div>
        <VegIndicator type="veg" showLabel />
        <VegIndicator type="non_veg" showLabel />
        <VegIndicator type="egg" showLabel />
      </div>,
    );
    expect(screen.getByText("Veg")).toBeInTheDocument();
    expect(screen.getByText("Non-Veg")).toBeInTheDocument();
    expect(screen.getByText("Egg")).toBeInTheDocument();
  });

  it("formats INR currency and IST business dates accurately", () => {
    const formatted = formatCurrency(450, "₹", "INR");
    expect(formatted).toContain("450.00");
    const istDate = getLocalDateString("Asia/Kolkata");
    expect(istDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("validates login, food item, and coupon schemas strictly", () => {
    expect(loginSchema.safeParse({ email: "bad", password: "123" }).success).toBe(false);
    expect(
      loginSchema.safeParse({ email: "admin@spice.in", password: "secret123" }).success,
    ).toBe(true);

    expect(
      foodItemSchema.safeParse({
        category_id: "00000000-0000-0000-0000-000000000001",
        name: "Paneer Tikka",
        description: "Charcoal grilled paneer",
        dietary_type: "veg",
        current_price: 260,
        prep_time_minutes: 15,
        availability_status: "available",
      }).success,
    ).toBe(true);

    const parsedCoupon = couponSchema.parse({
      code: " welcome20 ",
      title: "Welcome",
      discount_type: "percentage",
      discount_value: 20,
    });
    expect(parsedCoupon.code).toBe("WELCOME20");
  });

  it("prevents duplicate customer signup with the same email in preview mode", () => {
    localStorage.clear();
    const res = demoStore.registerCustomer({
      full_name: "Test Customer",
      mobile: "9876543210",
      email: "UniqueUser@Example.com",
      password: "password123",
    });
    expect(res.profile.email).toBe("uniqueuser@example.com");
    expect(res.roles).toEqual(["customer"]);

    expect(() =>
      demoStore.registerCustomer({
        full_name: "Duplicate User",
        mobile: "9876543210",
        email: "uniqueuser@example.com",
        password: "password123",
      }),
    ).toThrow(/already exists/i);

    const loginOk = demoStore.loginWithEmail("UNIQUEUSER@example.com", "password123");
    expect(loginOk.profile.full_name).toBe("Test Customer");
    expect(() => demoStore.loginWithEmail("uniqueuser@example.com", "wrongpass")).toThrow(
      /invalid email or password/i,
    );
  });

  it("marks delivery orders out_for_delivery when agent is assigned and keeps ready on KDS completion", () => {
    const testSettings: RestaurantSettings = {
      id: 1,
      restaurant_id: null,
      name: "Test Kitchen",
      tagline: "Fresh",
      description: "Test",
      logo_url: null,
      banner_url: null,
      contact_number: "9876543210",
      email: "test@example.com",
      address: "Test Street",
      opening_time: "09:00",
      closing_time: "23:00",
      opening_hours: {},
      holidays: [],
      is_open: true,
      delivery_charge: 40,
      free_delivery_above: 499,
      min_order_value: 100,
      prep_time_minutes: 25,
      currency_code: "INR",
      currency_symbol: "₹",
      tax_rate_percent: 5,
      timezone: "Asia/Kolkata",
      theme_primary_color: "#D95D24",
      theme_accent_color: "#B91C1C",
      social_links: {},
      auto_deduct_inventory: false,
      auto_mark_out_of_stock: false,
      updated_at: new Date().toISOString(),
    };
    const deliveryOrder = demoStore.placeOrder({
      orderSource: "online",
      orderType: "delivery",
      customerId: "demo-customer-1",
      guestName: "Test Buyer",
      guestPhone: "9876543210",
      items: [
        {
          food_item_id: demoStore.foods[0].id,
          quantity: 1,
          customization_ids: [],
        },
      ],
      payments: [{ payment_method: "cod", amount: 0, mark_collected: false }],
      settings: testSettings,
    });

    demoStore.updateKitchen(deliveryOrder.order_id, "ready");
    demoStore.updateKitchen(deliveryOrder.order_id, "completed");
    const afterKds = demoStore.orders.find((o) => o.id === deliveryOrder.order_id)!;
    expect(afterKds.order_status).toBe("ready");

    demoStore.assignAgent(deliveryOrder.order_id, demoStore.agents[0].id);
    const afterAssign = demoStore.orders.find((o) => o.id === deliveryOrder.order_id)!;
    expect(afterAssign.order_status).toBe("out_for_delivery");
    expect(afterAssign.delivery_assignments?.[0]?.status).toBe("out_for_delivery");

    const autoDelivered = demoStore.recordPayment(
      deliveryOrder.order_id,
      "cod",
      afterAssign.total_amount,
    );
    expect(autoDelivered).toBe(true);
    const afterCod = demoStore.orders.find((o) => o.id === deliveryOrder.order_id)!;
    expect(afterCod.order_status).toBe("delivered");
    expect(afterCod.payment_status).toBe("cash_collected");
    expect(afterCod.delivery_assignments?.[0]?.status).toBe("delivered");
  });

  it("allows deleting delivery agents without active deliveries and blocks deleting busy ones", async () => {
    const busyAgent = demoStore.agents[0];
    const idleAgent = demoStore.agents[1];

    const pendingOrder = demoStore.placeOrder({
      orderSource: "online",
      orderType: "delivery",
      customerId: "demo-customer-1",
      guestName: "Active Order Buyer",
      guestPhone: "9876543210",
      items: [
        {
          food_item_id: demoStore.foods[0].id,
          quantity: 1,
          customization_ids: [],
        },
      ],
      payments: [{ payment_method: "cod", amount: 0, mark_collected: false }],
      settings: {
        id: 1,
        restaurant_id: null,
        name: "Test Kitchen",
        tagline: "Fresh",
        description: "Test",
        logo_url: null,
        banner_url: null,
        contact_number: "9876543210",
        email: "test@example.com",
        address: "Test Street",
        opening_time: "09:00",
        closing_time: "23:00",
        opening_hours: {},
        holidays: [],
        is_open: true,
        delivery_charge: 40,
        free_delivery_above: 499,
        min_order_value: 100,
        prep_time_minutes: 25,
        currency_code: "INR",
        currency_symbol: "₹",
        tax_rate_percent: 5,
        timezone: "Asia/Kolkata",
        theme_primary_color: "#D95D24",
        theme_accent_color: "#B91C1C",
        social_links: {},
        auto_deduct_inventory: false,
        auto_mark_out_of_stock: false,
        updated_at: new Date().toISOString(),
      },
    });
    demoStore.assignAgent(pendingOrder.order_id, busyAgent.id);

    expect(() => demoStore.deleteAgent(busyAgent.id)).toThrow(/active deliveries/i);
    expect(() => demoStore.deleteAgent(idleAgent.id)).not.toThrow();
    expect(demoStore.agents.some((a) => a.id === idleAgent.id)).toBe(false);
  });

  it("exposes all 10 standard food categories and saves items into the selected category", () => {
    const names = STANDARD_CATEGORIES.map((c) => c.name);
    expect(names).toEqual([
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
    expect(demoStore.categories.map((c) => c.name)).toEqual(names);

    const biryaniCat = demoStore.categories.find((c) => c.slug === "biryani")!;
    const saved = demoStore.saveFoodItem({
      name: "Test Chicken Biriyani",
      category_id: biryaniCat.id,
      dietary_type: "non_veg",
      current_price: 280,
    });
    expect(saved.category_id).toBe(biryaniCat.id);
    expect(saved.food_categories?.name).toBe("Biryani");
  });
});
