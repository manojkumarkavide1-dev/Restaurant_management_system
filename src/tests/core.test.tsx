import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { VegIndicator } from "@/components/shared/StatusIndicators";
import { demoStore } from "@/services/demoStore";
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
});
