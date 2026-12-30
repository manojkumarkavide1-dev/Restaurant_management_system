import {
  getPrimaryStaffRole,
  STAFF_ROLE_LABELS,
  STAFF_ROLE_ORDER,
} from "@/constants/staffRoles";
import { demoStore } from "@/services/demoStore";
import { createIsolatedAuthClient, isSupabaseConfigured, supabase } from "@/services/supabase";
import type {
  AppRole,
  Coupon,
  CustomerAddress,
  DeliveryAgent,
  FoodCategory,
  FoodItem,
  FoodSalesRow,
  InventoryItem,
  Order,
  OrderSource,
  OrderStatus,
  OrderType,
  PaymentMethod,
  Profile,
  RestaurantSettings,
  RestaurantTable,
  SalesAnalyticsPayload,
  SoldOutHistoryRow,
  StaffMemberRecord,
} from "@/types/domain";

/** Upload an image file to a Supabase Storage bucket (or object URL in offline preview). */
export async function uploadPublicAsset(
  bucket: "branding" | "menu-images" | "avatars",
  file: File,
  folder = "uploads",
): Promise<string> {
  if (!isSupabaseConfigured) {
    return URL.createObjectURL(file);
  }
  const ext = file.name.split(".").pop() || "png";
  const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

  const { error } = await supabase.storage.from(bucket).upload(path, file, {
    cacheControl: "3600",
    upsert: true,
  });
  if (error) throw error;

  const { data } = supabase.storage.from(bucket).getPublicUrl(path);
  return data.publicUrl;
}

export async function fetchCategories(includeInactive = false): Promise<FoodCategory[]> {
  if (!isSupabaseConfigured) {
    return includeInactive
      ? demoStore.categories
      : demoStore.categories.filter((c) => c.is_active);
  }
  let q = supabase.from("food_categories").select("*").order("sort_order", { ascending: true });
  if (!includeInactive) q = q.eq("is_active", true);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as FoodCategory[];
}

export async function fetchMenuItems(includeArchived = false): Promise<FoodItem[]> {
  if (!isSupabaseConfigured) {
    return includeArchived
      ? demoStore.foods
      : demoStore.foods.filter((f) => !f.is_archived);
  }
  let q = supabase
    .from("food_items")
    .select("*, food_categories(*), food_customizations(*)")
    .order("sort_order", { ascending: true });
  if (!includeArchived) q = q.eq("is_archived", false);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as FoodItem[];
}

export async function fetchActiveCoupons(): Promise<Coupon[]> {
  if (!isSupabaseConfigured) {
    return demoStore.coupons.filter((c) => c.is_active);
  }
  const { data, error } = await supabase
    .from("coupons")
    .select("*")
    .eq("is_active", true)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as Coupon[];
}

export async function validateCouponServer(
  code: string,
  userId: string | undefined,
  subtotal: number,
  items: Array<{ food_item_id: string; line_total: number }>,
) {
  if (!isSupabaseConfigured) {
    const match = demoStore.coupons.find(
      (c) => c.is_active && c.code.toUpperCase() === code.trim().toUpperCase(),
    );
    if (!match) return { valid: false, message: "Invalid or inactive coupon code" };
    if (subtotal < match.min_order_value) {
      return { valid: false, message: `Minimum order value of ₹${match.min_order_value} required` };
    }
    let discount =
      match.discount_type === "percentage"
        ? Number(((subtotal * match.discount_value) / 100).toFixed(2))
        : match.discount_value;
    if (match.max_discount !== null) discount = Math.min(discount, match.max_discount);
    return {
      valid: true,
      coupon_id: match.id,
      discount_amount: Math.min(discount, subtotal),
      message: "Coupon applied in preview mode",
    };
  }
  const { data, error } = await supabase.rpc("validate_coupon_server", {
    p_code: code,
    p_user_id: userId ?? null,
    p_subtotal: subtotal,
    p_items: items,
  });
  if (error) throw error;
  return data as { valid: boolean; coupon_id?: string; discount_amount?: number; message: string };
}

export async function fetchAddresses(userId: string): Promise<CustomerAddress[]> {
  if (!isSupabaseConfigured) {
    return demoStore.addresses;
  }
  const { data, error } = await supabase
    .from("addresses")
    .select("*")
    .eq("user_id", userId)
    .order("is_default", { ascending: false });
  if (error) throw error;
  return (data ?? []) as CustomerAddress[];
}

export async function placeOnlineOrder(params: {
  orderType: "delivery" | "takeaway";
  paymentMethod: "razorpay" | "cod" | "cash";
  addressId?: string | null;
  pickupTime?: string | null;
  couponCode?: string | null;
  specialInstructions?: string | null;
  idempotencyKey: string;
  items: Array<{
    food_item_id: string;
    quantity: number;
    customization_ids: string[];
    special_instructions?: string;
  }>;
}) {
  if (!isSupabaseConfigured) {
    let activeProfile: Profile | null = null;
    try {
      const raw = localStorage.getItem("rms_preview_active_session_v1");
      activeProfile = raw ? (JSON.parse(raw) as { profile?: Profile }).profile ?? null : null;
    } catch {
      activeProfile = null;
    }
    const addr = demoStore.addresses.find((a) => a.id === params.addressId) ?? demoStore.addresses[0];
    return demoStore.placeOrder({
      orderSource: "online",
      orderType: params.orderType,
      customerId: activeProfile?.id ?? "demo-customer-1",
      guestName: activeProfile?.full_name ?? addr?.recipient_name ?? "Aarav Sharma",
      guestPhone: activeProfile?.mobile ?? addr?.mobile ?? "+91 98765 11111",
      guestEmail: activeProfile?.email,
      pickupTime: params.pickupTime,
      deliveryAddress:
        params.orderType === "delivery" && addr
          ? {
              label: addr.label,
              recipient_name: addr.recipient_name,
              mobile: addr.mobile,
              address_line: addr.address_line,
              landmark: addr.landmark,
              city: addr.city,
              pin_code: addr.pin_code,
            }
          : null,
      couponCode: params.couponCode,
      specialInstructions: params.specialInstructions,
      items: params.items,
      payments: [{ payment_method: params.paymentMethod, amount: 0, mark_collected: false }],
      settings: demoStore.settings!,
    });
  }
  const { data, error } = await supabase.rpc("place_online_order", {
    p_order_type: params.orderType,
    p_payment_method: params.paymentMethod,
    p_address_id: params.addressId ?? null,
    p_pickup_time: params.pickupTime ?? null,
    p_coupon_code: params.couponCode ?? null,
    p_special_instructions: params.specialInstructions ?? null,
    p_idempotency_key: params.idempotencyKey,
    p_items: params.items,
  });
  if (error) throw error;
  return data as {
    order_id: string;
    order_number: string;
    token_number: string;
    total_amount: number;
    deduplicated: boolean;
  };
}

export async function createPosOrder(params: {
  orderSource: OrderSource;
  orderType: OrderType;
  customerId?: string | null;
  guestName?: string;
  guestPhone?: string;
  guestEmail?: string;
  tableId?: string | null;
  tableNumber?: string | null;
  guestCount?: number | null;
  pickupTime?: string | null;
  deliveryAddress?: Record<string, unknown> | null;
  manualDiscount?: number;
  couponCode?: string | null;
  specialInstructions?: string | null;
  idempotencyKey: string;
  items: Array<{
    food_item_id: string;
    quantity: number;
    customization_ids: string[];
    special_instructions?: string;
  }>;
  payments: Array<{
    payment_method: PaymentMethod;
    amount: number;
    mark_collected: boolean;
    reference_number?: string;
    notes?: string;
  }>;
  sendToKitchen: boolean;
}) {
  if (!isSupabaseConfigured) {
    return demoStore.placeOrder({
      ...params,
      settings: demoStore.settings!,
    });
  }
  const { data, error } = await supabase.rpc("create_pos_order", {
    p_order_source: params.orderSource,
    p_order_type: params.orderType,
    p_customer_id: params.customerId ?? null,
    p_guest_name: params.guestName || "Walk-in Guest",
    p_guest_phone: params.guestPhone || null,
    p_guest_email: params.guestEmail || null,
    p_table_id: params.tableId ?? null,
    p_table_number: params.tableNumber ?? null,
    p_guest_count: params.guestCount ?? null,
    p_pickup_time: params.pickupTime ?? null,
    p_delivery_address: params.deliveryAddress ?? null,
    p_manual_discount: params.manualDiscount ?? 0,
    p_coupon_code: params.couponCode ?? null,
    p_special_instructions: params.specialInstructions ?? null,
    p_idempotency_key: params.idempotencyKey,
    p_items: params.items,
    p_payments: params.payments,
    p_send_to_kitchen: params.sendToKitchen,
  });
  if (error) throw error;
  return data as {
    order_id: string;
    order_number: string;
    token_number: string;
    total_amount: number;
    payment_status: string;
  };
}

export async function recordOrderPayment(params: {
  orderId: string;
  paymentMethod: PaymentMethod;
  amount: number;
  referenceNumber?: string;
  notes?: string;
}): Promise<{
  order_id: string;
  amount_paid?: number;
  remaining_balance?: number;
  payment_status?: string;
  auto_delivered?: boolean;
}> {
  if (!isSupabaseConfigured) {
    const autoDelivered = demoStore.recordPayment(
      params.orderId,
      params.paymentMethod,
      params.amount,
    );
    return { order_id: params.orderId, auto_delivered: autoDelivered };
  }
  const { data, error } = await supabase.rpc("record_order_payment", {
    p_order_id: params.orderId,
    p_payment_method: params.paymentMethod,
    p_amount: params.amount,
    p_reference_number: params.referenceNumber ?? null,
    p_notes: params.notes ?? null,
  });
  if (error) throw error;
  return data as {
    order_id: string;
    amount_paid?: number;
    remaining_balance?: number;
    payment_status?: string;
    auto_delivered?: boolean;
  };
}

export async function transitionOrderStatus(
  orderId: string,
  newStatus: OrderStatus,
  reason?: string,
) {
  if (!isSupabaseConfigured) {
    demoStore.transitionOrder(orderId, newStatus, reason);
    return;
  }
  const { error } = await supabase.rpc("transition_order_status", {
    p_order_id: orderId,
    p_new_status: newStatus,
    p_reason: reason ?? null,
  });
  if (error) throw error;
}

export async function fetchOrders(filters?: {
  customerId?: string;
  limit?: number;
}): Promise<Order[]> {
  if (!isSupabaseConfigured) {
    const list = filters?.customerId
      ? demoStore.orders.filter((o) => o.customer_id === filters.customerId)
      : demoStore.orders;
    return list.slice(0, filters?.limit ?? 150);
  }
  let q = supabase
    .from("orders")
    .select(
      "*, order_items(*), kitchen_orders(kitchen_status, ready_at), delivery_assignments(id, status, delivery_agents(*))",
    )
    .order("created_at", { ascending: false })
    .limit(filters?.limit ?? 150);

  if (filters?.customerId) {
    q = q.eq("customer_id", filters.customerId);
  }
  const { data, error } = await q;
  if (error) {
    if (error.message?.toLowerCase().includes("recursion") || error.message?.includes("delivery_assignments")) {
      let fallbackQ = supabase
        .from("orders")
        .select("*, order_items(*)")
        .order("created_at", { ascending: false })
        .limit(filters?.limit ?? 150);
      if (filters?.customerId) {
        fallbackQ = fallbackQ.eq("customer_id", filters.customerId);
      }
      const { data: fbData, error: fbErr } = await fallbackQ;
      if (fbErr) throw fbErr;
      return (fbData ?? []) as Order[];
    }
    throw error;
  }
  return (data ?? []) as Order[];
}

export async function fetchOrderById(orderId: string): Promise<Order | null> {
  if (!isSupabaseConfigured) {
    return demoStore.orders.find((o) => o.id === orderId) ?? null;
  }
  const { data, error } = await supabase
    .from("orders")
    .select(
      "*, order_items(*), kitchen_orders(*), delivery_assignments(id, status, delivery_agents(*))",
    )
    .eq("id", orderId)
    .single();
  if (error) {
    if (error.message?.toLowerCase().includes("recursion") || error.message?.includes("delivery_assignments")) {
      const { data: fbData, error: fbErr } = await supabase
        .from("orders")
        .select("*, order_items(*)")
        .eq("id", orderId)
        .single();
      if (fbErr) throw fbErr;
      return fbData as Order;
    }
    throw error;
  }
  return data as Order;
}

export async function fetchSalesAnalytics(
  granularity: "day" | "month" | "year",
  targetDate: string,
): Promise<SalesAnalyticsPayload> {
  if (!isSupabaseConfigured) {
    return demoStore.getSalesAnalytics(granularity, targetDate);
  }
  const { data, error } = await supabase.rpc("get_sales_period_analytics", {
    p_granularity: granularity,
    p_target_date: targetDate,
  });
  if (error) throw error;
  return data as SalesAnalyticsPayload;
}

export async function fetchFoodSalesAnalytics(
  startDate: string,
  endDate: string,
): Promise<FoodSalesRow[]> {
  if (!isSupabaseConfigured) {
    return demoStore.getFoodSales();
  }
  const { data, error } = await supabase.rpc("get_food_sales_analytics", {
    p_start_date: startDate,
    p_end_date: endDate,
  });
  if (error) throw error;
  return (data ?? []) as FoodSalesRow[];
}

export async function fetchSoldOutAnalytics(
  startDate: string,
  endDate: string,
): Promise<SoldOutHistoryRow[]> {
  if (!isSupabaseConfigured) {
    return demoStore.soldOutHistory;
  }
  const { data, error } = await supabase.rpc("get_sold_out_analytics", {
    p_start_date: startDate,
    p_end_date: endDate,
  });
  if (error) throw error;
  return (data ?? []) as SoldOutHistoryRow[];
}

export async function fetchRestaurantTables(): Promise<RestaurantTable[]> {
  if (!isSupabaseConfigured) {
    return demoStore.tables;
  }
  const { data, error } = await supabase
    .from("restaurant_tables")
    .select("*")
    .order("table_number", { ascending: true });
  if (error) throw error;
  return (data ?? []) as RestaurantTable[];
}

export async function fetchDeliveryAgents(): Promise<DeliveryAgent[]> {
  if (!isSupabaseConfigured) {
    return demoStore.agents;
  }
  const { data, error } = await supabase
    .from("delivery_agents")
    .select("*")
    .order("full_name", { ascending: true });
  if (error) throw error;
  return (data ?? []) as DeliveryAgent[];
}

export async function fetchInventoryItems(): Promise<InventoryItem[]> {
  if (!isSupabaseConfigured) {
    return demoStore.inventory;
  }
  const { data, error } = await supabase
    .from("inventory_items")
    .select("*")
    .order("name", { ascending: true });
  if (error) throw error;
  return (data ?? []) as InventoryItem[];
}

export async function fetchCustomerDirectory(): Promise<Profile[]> {
  if (!isSupabaseConfigured) {
    return demoStore.getDirectory();
  }
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw error;
  return (data ?? []) as Profile[];
}

export async function updateRestaurantSettings(
  updates: Partial<RestaurantSettings>,
): Promise<void> {
  if (!isSupabaseConfigured) {
    demoStore.settings = {
      ...(demoStore.settings as RestaurantSettings),
      ...updates,
      updated_at: new Date().toISOString(),
    };
    return;
  }
  const { error } = await supabase
    .from("restaurant_settings")
    .update(updates)
    .eq("id", 1);
  if (error) throw error;
}

export async function provisionStaffOrAgentAccount(params: {
  full_name: string;
  email: string;
  mobile: string;
  password: string;
  role: AppRole;
  designation?: string;
  shift_name?: string;
  vehicle_type?: string;
  vehicle_registration?: string;
  create_login?: boolean;
}): Promise<{ user_id: string; email_confirmed: boolean; dispatch_only?: boolean }> {
  const cleanEmail = params.email.trim().toLowerCase();
  const cleanName = params.full_name.trim();
  const cleanMobile = params.mobile.trim();
  const shouldCreateLogin = params.create_login !== false;

  if (!isSupabaseConfigured) {
    if (
      params.role === "delivery_agent" &&
      cleanEmail &&
      demoStore.agents.some((a) => a.email.trim().toLowerCase() === cleanEmail)
    ) {
      throw new Error("A delivery agent with this email already exists. Use a different email.");
    }
    const newUid = shouldCreateLogin ? `demo-${params.role}-${Date.now()}` : null;
    if (params.role === "delivery_agent") {
      demoStore.agents.push({
        id: `agent-${Date.now()}`,
        user_id: newUid,
        full_name: cleanName,
        mobile: cleanMobile,
        email: cleanEmail,
        avatar_url: null,
        vehicle_type: (params.vehicle_type as DeliveryAgent["vehicle_type"]) || "bike",
        vehicle_registration: params.vehicle_registration?.trim() || "",
        is_active: true,
        is_available: true,
        gps_consent_granted: false,
        current_lat: null,
        current_lng: null,
        location_updated_at: null,
        total_deliveries: 0,
      });
      if (newUid && params.password) {
        demoStore.registerProvisionedCredentials({
          user_id: newUid,
          full_name: cleanName,
          email: cleanEmail,
          mobile: cleanMobile,
          password: params.password,
          role: "delivery_agent",
        });
      }
    } else {
      demoStore.addStaffMember({
        user_id: newUid ?? `demo-${params.role}-${Date.now()}`,
        full_name: cleanName,
        email: cleanEmail,
        mobile: cleanMobile,
        password: params.password,
        role: params.role,
        designation: params.designation,
        shift_name: params.shift_name,
      });
    }
    return { user_id: newUid ?? `dispatch-${Date.now()}`, email_confirmed: shouldCreateLogin, dispatch_only: !shouldCreateLogin };
  }

  // 1. Try deployed Edge Function first when login account is requested
  if (shouldCreateLogin && cleanEmail && params.password) {
    const { data: fnData, error: fnErr } = await supabase.functions.invoke("manage-staff", {
      body: {
        action: "create_staff",
        ...params,
        email: cleanEmail,
        full_name: cleanName,
        mobile: cleanMobile,
      },
    });

    if (!fnErr && !fnData?.error && fnData?.user_id) {
      return { user_id: String(fnData.user_id), email_confirmed: true };
    }

    const fnErrMsg = String(fnData?.error || fnErr?.message || "");
    const isUnreachableEdgeFn =
      fnErrMsg.toLowerCase().includes("edge function") ||
      fnErrMsg.toLowerCase().includes("failed to fetch") ||
      fnErrMsg.includes("404");

    if (!isUnreachableEdgeFn && fnErrMsg) {
      throw new Error(fnErrMsg);
    }
  }

  const callProvisionRpc = async (allowWithoutLogin: boolean) => {
    const { data, error } = await supabase.rpc("admin_provision_staff_or_agent", {
      p_email: cleanEmail,
      p_full_name: cleanName,
      p_mobile: cleanMobile || null,
      p_role: params.role,
      p_designation: params.designation || null,
      p_shift_name: params.shift_name || "General",
      p_vehicle_type: params.vehicle_type || "bike",
      p_vehicle_registration: params.vehicle_registration || "",
      p_allow_without_login: allowWithoutLogin,
    });
    if (error) {
      if (error.message.includes("admin_provision_staff_or_agent")) {
        throw new Error(
          "Run supabase/migrations/0011_multi_agents_and_delete_orders.sql in Supabase SQL Editor.",
        );
      }
      throw new Error(error.message);
    }
    return data as {
      ok: boolean;
      code?: string;
      message?: string;
      user_id?: string;
      email_confirmed?: boolean;
      dispatch_only?: boolean;
    };
  };

  // Dispatch-only delivery agent without auth login
  if (params.role === "delivery_agent" && !shouldCreateLogin) {
    const dispatchRes = await callProvisionRpc(true);
    if (!dispatchRes?.ok || !dispatchRes.user_id) {
      throw new Error(dispatchRes?.message || "Failed to add delivery agent");
    }
    return {
      user_id: dispatchRes.user_id,
      email_confirmed: false,
      dispatch_only: true,
    };
  }

  // 2. Check if user already exists in auth.users and promote
  const firstPayload = await callProvisionRpc(false);

  if (firstPayload?.ok && firstPayload.user_id) {
    return {
      user_id: firstPayload.user_id,
      email_confirmed: Boolean(firstPayload.email_confirmed),
      dispatch_only: Boolean(firstPayload.dispatch_only),
    };
  }

  if (firstPayload?.code !== "USER_NOT_FOUND") {
    throw new Error(firstPayload?.message || "Failed to provision account");
  }

  // 3. Create new auth account in isolated client so current admin stays signed in
  const isolatedClient = createIsolatedAuthClient();
  const { data: signUpData, error: signUpErr } = await isolatedClient.auth.signUp({
    email: cleanEmail,
    password: params.password,
    options: {
      emailRedirectTo: `${window.location.origin}/login`,
      data: {
        full_name: cleanName,
        mobile: cleanMobile,
      },
    },
  });

  if (signUpErr) {
    if (params.role === "delivery_agent" && signUpErr.message.toLowerCase().includes("rate limit")) {
      const dispatchRes = await callProvisionRpc(true);
      if (dispatchRes?.ok && dispatchRes.user_id) {
        return {
          user_id: dispatchRes.user_id,
          email_confirmed: false,
          dispatch_only: true,
        };
      }
    }
    if (signUpErr.message.toLowerCase().includes("rate limit")) {
      throw new Error(
        "Supabase email rate limit exceeded. Wait a few minutes, disable 'Confirm email' in Supabase Auth, or have the user register at /register first.",
      );
    }
    throw new Error(signUpErr.message);
  }

  if (!signUpData.user) {
    throw new Error("Could not create Supabase auth user");
  }

  const secondPayload = await callProvisionRpc(false);
  if (!secondPayload?.ok || !secondPayload.user_id) {
    throw new Error(secondPayload?.message || "Failed to assign profile & role");
  }

  return {
    user_id: secondPayload.user_id,
    email_confirmed: Boolean(secondPayload.email_confirmed || signUpData.session),
    dispatch_only: Boolean(secondPayload.dispatch_only),
  };
}

export async function deleteClosedOrder(orderId: string): Promise<void> {
  if (!isSupabaseConfigured) {
    const target = demoStore.orders.find((o) => o.id === orderId);
    if (!target) throw new Error("Order not found");
    if (!["delivered", "completed", "picked_up", "cancelled"].includes(target.order_status)) {
      throw new Error("Only delivered, completed, picked up, or cancelled orders can be deleted");
    }
    demoStore.orders = demoStore.orders.filter((o) => o.id !== orderId);
    return;
  }
  const { error } = await supabase.rpc("delete_closed_order", { p_order_id: orderId });
  if (error) {
    if (error.message.includes("delete_closed_order")) {
      throw new Error(
        "Run supabase/migrations/0011_multi_agents_and_delete_orders.sql in Supabase SQL Editor to enable deleting closed orders.",
      );
    }
    throw new Error(error.message);
  }
}

export async function deleteDeliveryAgent(agentId: string): Promise<void> {
  if (!isSupabaseConfigured) {
    demoStore.deleteAgent(agentId);
    return;
  }

  const { error } = await supabase.rpc("delete_delivery_agent", { p_agent_id: agentId });
  if (error) {
    if (error.message.includes("delete_delivery_agent")) {
      const { error: directErr } = await supabase
        .from("delivery_agents")
        .delete()
        .eq("id", agentId);
      if (directErr) {
        if (directErr.message.includes("delivery_assignments")) {
          throw new Error(
            "Run supabase/migrations/0015_delete_delivery_agent.sql in Supabase SQL Editor to delete agents with past delivery records.",
          );
        }
        throw new Error(directErr.message);
      }
      return;
    }
    throw new Error(error.message);
  }
}

export async function fetchStaffDirectory(): Promise<StaffMemberRecord[]> {
  if (!isSupabaseConfigured) {
    return demoStore.getStaffDirectory();
  }

  const [staffRes, rolesRes, agentsRes] = await Promise.all([
    supabase
      .from("staff")
      .select("id, user_id, employee_code, designation, shift_name, is_active, created_at")
      .order("created_at", { ascending: false }),
    supabase
      .from("user_roles")
      .select("user_id, role, created_at")
      .in("role", STAFF_ROLE_ORDER),
    supabase
      .from("delivery_agents")
      .select("id, user_id, full_name, mobile, email, is_active, created_at")
      .order("created_at", { ascending: false }),
  ]);

  if (staffRes.error) throw staffRes.error;
  if (rolesRes.error) throw rolesRes.error;
  if (agentsRes.error) throw agentsRes.error;

  const staffRows = (staffRes.data ?? []) as Array<{
    id: string;
    user_id: string;
    employee_code: string | null;
    designation: string;
    shift_name: string;
    is_active: boolean;
    created_at: string;
  }>;
  const roleRows = (rolesRes.data ?? []) as Array<{
    user_id: string;
    role: AppRole;
    created_at: string;
  }>;
  const agentRows = (agentsRes.data ?? []) as Array<{
    id: string;
    user_id: string | null;
    full_name: string;
    mobile: string | null;
    email: string;
    is_active: boolean;
    created_at: string;
  }>;

  const userIds = Array.from(
    new Set([
      ...staffRows.map((s) => s.user_id),
      ...roleRows.map((r) => r.user_id),
      ...agentRows.map((a) => a.user_id).filter((id): id is string => Boolean(id)),
    ]),
  );

  const profileMap = new Map<
    string,
    { id: string; full_name: string; email: string; mobile: string | null; is_active: boolean; created_at: string }
  >();

  if (userIds.length > 0) {
    const { data: profData, error: profErr } = await supabase
      .from("profiles")
      .select("id, full_name, email, mobile, is_active, created_at")
      .in("id", userIds);
    if (profErr) throw profErr;
    for (const p of profData ?? []) {
      profileMap.set(String(p.id), {
        id: String(p.id),
        full_name: String(p.full_name ?? ""),
        email: String(p.email ?? ""),
        mobile: (p.mobile as string | null) ?? null,
        is_active: Boolean(p.is_active),
        created_at: String(p.created_at),
      });
    }
  }

  const staffByUser = new Map(staffRows.map((s) => [s.user_id, s]));
  const rolesByUser = new Map<string, Set<AppRole>>();
  const roleCreatedAt = new Map<string, string>();
  for (const r of roleRows) {
    if (!rolesByUser.has(r.user_id)) rolesByUser.set(r.user_id, new Set());
    rolesByUser.get(r.user_id)!.add(r.role);
    if (!roleCreatedAt.has(r.user_id)) roleCreatedAt.set(r.user_id, r.created_at);
  }
  const agentByUser = new Map(
    agentRows.filter((a) => Boolean(a.user_id)).map((a) => [a.user_id!, a]),
  );

  const directory: StaffMemberRecord[] = [];

  for (const uid of userIds) {
    const prof = profileMap.get(uid);
    const stf = staffByUser.get(uid);
    const agt = agentByUser.get(uid);
    const roleSet = new Set<AppRole>(rolesByUser.get(uid) ?? []);
    if (agt) roleSet.add("delivery_agent");

    const roles = STAFF_ROLE_ORDER.filter((r) => roleSet.has(r));
    if (roles.length === 0 && !stf && !agt) continue;

    const primaryRole = getPrimaryStaffRole(roles);
    const profileActive = prof ? prof.is_active : true;
    const recordActive = stf
      ? Boolean(stf.is_active)
      : agt
        ? Boolean(agt.is_active)
        : true;

    directory.push({
      key: uid,
      staff_id: stf?.id ?? null,
      user_id: uid,
      agent_id: agt?.id ?? null,
      employee_code: stf?.employee_code ?? null,
      full_name: prof?.full_name?.trim() || agt?.full_name?.trim() || prof?.email || "Staff Member",
      email: prof?.email || agt?.email || "",
      mobile: prof?.mobile || agt?.mobile || null,
      designation: stf?.designation || STAFF_ROLE_LABELS[primaryRole],
      shift_name: stf?.shift_name || (roles.includes("delivery_agent") ? "Delivery" : "General"),
      roles,
      is_active: Boolean(profileActive && recordActive),
      created_at: stf?.created_at || agt?.created_at || prof?.created_at || roleCreatedAt.get(uid) || "",
    });
  }

  for (const agt of agentRows) {
    if (agt.user_id) continue;
    directory.push({
      key: `agent:${agt.id}`,
      staff_id: null,
      user_id: null,
      agent_id: agt.id,
      employee_code: null,
      full_name: agt.full_name,
      email: agt.email,
      mobile: agt.mobile,
      designation: "Delivery Agent",
      shift_name: "Delivery",
      roles: ["delivery_agent"],
      is_active: Boolean(agt.is_active),
      created_at: agt.created_at,
    });
  }

  return directory.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function setStaffMemberActive(
  member: StaffMemberRecord,
  isActive: boolean,
): Promise<void> {
  if (!isSupabaseConfigured) {
    demoStore.setStaffActive(member.key, isActive);
    return;
  }

  const { error } = await supabase.rpc("set_staff_member_active", {
    p_user_id: member.user_id,
    p_agent_id: member.agent_id,
    p_is_active: isActive,
  });

  if (!error) return;

  if (!error.message.includes("set_staff_member_active")) {
    throw new Error(error.message);
  }

  if (member.user_id) {
    const { error: profErr } = await supabase
      .from("profiles")
      .update({ is_active: isActive })
      .eq("id", member.user_id);
    if (profErr) throw new Error(profErr.message);

    if (member.staff_id) {
      const { error: stfErr } = await supabase
        .from("staff")
        .update({ is_active: isActive })
        .eq("user_id", member.user_id);
      if (stfErr) throw new Error(stfErr.message);
    }

    if (member.agent_id) {
      const { error: agtErr } = await supabase
        .from("delivery_agents")
        .update({
          is_active: isActive,
          ...(isActive ? {} : { is_available: false }),
        })
        .eq("user_id", member.user_id);
      if (agtErr) throw new Error(agtErr.message);
    }
  } else if (member.agent_id) {
    const { error: agtErr } = await supabase
      .from("delivery_agents")
      .update({
        is_active: isActive,
        ...(isActive ? {} : { is_available: false }),
      })
      .eq("id", member.agent_id);
    if (agtErr) throw new Error(agtErr.message);
  }
}

export async function markStaffActiveOnLogin(email?: string): Promise<boolean> {
  if (!isSupabaseConfigured) {
    return email ? demoStore.markStaffActiveByEmail(email) : false;
  }
  try {
    const { data, error } = await supabase.rpc("mark_staff_active_on_login");
    if (error) return false;
    return Boolean((data as { activated?: boolean } | null)?.activated);
  } catch {
    return false;
  }
}
