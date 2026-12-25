import { demoStore } from "@/services/demoStore";
import { isSupabaseConfigured, supabase } from "@/services/supabase";
import type {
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
}) {
  if (!isSupabaseConfigured) {
    demoStore.recordPayment(params.orderId, params.paymentMethod, params.amount);
    return { order_id: params.orderId };
  }
  const { data, error } = await supabase.rpc("record_order_payment", {
    p_order_id: params.orderId,
    p_payment_method: params.paymentMethod,
    p_amount: params.amount,
    p_reference_number: params.referenceNumber ?? null,
    p_notes: params.notes ?? null,
  });
  if (error) throw error;
  return data;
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
