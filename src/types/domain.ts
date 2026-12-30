export type AppRole =
  | "customer"
  | "super_admin"
  | "admin"
  | "cashier"
  | "kitchen_staff"
  | "delivery_agent";

export type DietaryType = "veg" | "non_veg" | "egg";

export type AvailabilityStatus =
  | "available"
  | "out_of_stock"
  | "temporarily_unavailable"
  | "scheduled";

export type OrderSource = "online" | "admin_pos" | "manual_counter";
export type OrderType = "dine_in" | "takeaway" | "delivery";

export type OrderStatus =
  | "placed"
  | "confirmed"
  | "preparing"
  | "ready"
  | "out_for_delivery"
  | "delivered"
  | "picked_up"
  | "completed"
  | "cancelled";

export type KitchenStatus =
  | "new"
  | "accepted"
  | "preparing"
  | "ready"
  | "completed"
  | "cancelled";

export type PaymentMethod = "razorpay" | "cod" | "cash" | "upi" | "card";

export type PaymentStatus =
  | "pending"
  | "successful"
  | "failed"
  | "partially_paid"
  | "cash_collected"
  | "refund_initiated"
  | "partially_refunded"
  | "refunded";

export type DeliveryStatus =
  | "assigned"
  | "accepted"
  | "picked_up"
  | "out_for_delivery"
  | "delivered"
  | "reassigned"
  | "cancelled";

export type InventoryMovementType =
  | "addition"
  | "order_deduction"
  | "adjustment"
  | "wastage"
  | "reversal";

export interface Profile {
  id: string;
  full_name: string;
  mobile: string | null;
  email: string;
  avatar_url: string | null;
  loyalty_points: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface RestaurantSettings {
  id: number;
  restaurant_id: string | null;
  name: string;
  tagline: string;
  description: string;
  logo_url: string | null;
  banner_url: string | null;
  contact_number: string;
  email: string;
  address: string;
  opening_time: string;
  closing_time: string;
  opening_hours: Record<string, { open: string; close: string; closed: boolean }>;
  holidays: Array<{ date: string; reason: string }>;
  is_open: boolean;
  delivery_charge: number;
  free_delivery_above: number | null;
  min_order_value: number;
  prep_time_minutes: number;
  currency_code: string;
  currency_symbol: string;
  tax_rate_percent: number;
  timezone: string;
  theme_primary_color: string;
  theme_accent_color: string;
  social_links: {
    instagram?: string;
    facebook?: string;
    twitter?: string;
    website?: string;
  };
  auto_deduct_inventory: boolean;
  auto_mark_out_of_stock: boolean;
  updated_at: string;
}

export interface RestaurantTable {
  id: string;
  table_number: string;
  label: string | null;
  capacity: number;
  qr_token: string;
  status: "available" | "occupied" | "reserved";
  is_active: boolean;
}

export interface FoodCategory {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  image_url: string | null;
  sort_order: number;
  is_active: boolean;
}

export interface FoodCustomization {
  id: string;
  food_item_id: string;
  group_name: string;
  option_name: string;
  selection_type: "single" | "multiple";
  is_required: boolean;
  additional_price: number;
  is_available: boolean;
  sort_order: number;
}

export interface FoodItem {
  id: string;
  category_id: string;
  name: string;
  slug: string;
  description: string;
  image_url: string | null;
  dietary_type: DietaryType;
  current_price: number;
  original_price: number | null;
  prep_time_minutes: number;
  available_quantity: number | null;
  track_inventory: boolean;
  availability_status: AvailabilityStatus;
  is_popular: boolean;
  is_todays_special: boolean;
  is_customizable: boolean;
  offer_label: string | null;
  spice_level: "mild" | "medium" | "hot" | null;
  sort_order: number;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
  food_categories?: FoodCategory;
  food_customizations?: FoodCustomization[];
}

export interface CartCustomization {
  id: string;
  group_name: string;
  option_name: string;
  additional_price: number;
}

export interface CartItem {
  key: string;
  food_item_id: string;
  name: string;
  image_url: string | null;
  dietary_type: DietaryType;
  unit_price: number;
  quantity: number;
  customizations: CartCustomization[];
  special_instructions?: string;
}

export interface CustomerAddress {
  id: string;
  user_id: string;
  label: string;
  recipient_name: string;
  mobile: string;
  address_line: string;
  landmark: string | null;
  city: string;
  pin_code: string;
  lat: number | null;
  lng: number | null;
  is_default: boolean;
}

export interface OrderItem {
  id: string;
  order_id: string;
  food_item_id: string | null;
  food_name: string;
  category_name: string | null;
  dietary_type: DietaryType;
  purchased_unit_price: number;
  customization_total: number;
  quantity: number;
  customizations: CartCustomization[];
  special_instructions: string | null;
  item_total: number;
}

export interface Order {
  id: string;
  order_number: string;
  token_number: string;
  customer_id: string | null;
  guest_name: string;
  guest_phone: string | null;
  guest_email: string | null;
  order_source: OrderSource;
  order_type: OrderType;
  table_id: string | null;
  table_number: string | null;
  guest_count: number | null;
  pickup_time: string | null;
  delivery_address_snapshot: Omit<CustomerAddress, "id" | "user_id" | "is_default"> | null;
  subtotal: number;
  discount_amount: number;
  coupon_code: string | null;
  tax_amount: number;
  delivery_charge: number;
  total_amount: number;
  amount_paid: number;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  order_status: OrderStatus;
  special_instructions: string | null;
  cancellation_reason: string | null;
  estimated_delivery_at: string | null;
  created_by: string | null;
  created_at: string;
  completed_at: string | null;
  cancelled_at: string | null;
  order_items?: OrderItem[];
  kitchen_orders?: { kitchen_status: KitchenStatus; ready_at: string | null } | null;
  delivery_assignments?: Array<{
    id: string;
    status: DeliveryStatus;
    delivery_agents: DeliveryAgent | null;
  }>;
}

export interface DeliveryAgent {
  id: string;
  user_id: string | null;
  full_name: string;
  mobile: string;
  email: string;
  avatar_url: string | null;
  vehicle_type: "bike" | "scooter" | "car" | "bicycle";
  vehicle_registration: string;
  is_active: boolean;
  is_available: boolean;
  gps_consent_granted: boolean;
  current_lat: number | null;
  current_lng: number | null;
  location_updated_at: string | null;
  total_deliveries: number;
}

export interface Coupon {
  id: string;
  code: string;
  title: string;
  description: string | null;
  discount_type: "percentage" | "fixed";
  discount_value: number;
  max_discount: number | null;
  min_order_value: number;
  scope: "all" | "first_order" | "category" | "food_item";
  target_category_id: string | null;
  target_food_item_id: string | null;
  usage_limit: number | null;
  per_customer_limit: number;
  times_used: number;
  starts_at: string;
  expires_at: string | null;
  is_active: boolean;
}

export interface InventoryItem {
  id: string;
  name: string;
  sku: string | null;
  unit: "kg" | "g" | "l" | "ml" | "pcs";
  current_stock: number;
  reorder_level: number;
  cost_per_unit: number;
  supplier_name: string | null;
  supplier_contact: string | null;
  is_active: boolean;
  last_restocked_at: string | null;
}

export interface SalesAnalyticsPayload {
  granularity: "day" | "month" | "year";
  window_start: string;
  window_end: string;
  summary: {
    total_orders: number;
    completed_orders: number;
    pending_orders: number;
    cancelled_orders: number;
    total_food_units_sold: number;
    gross_sales: number;
    discounts: number;
    taxes: number;
    delivery_charges: number;
    net_sales: number;
    cash_collected: number;
    online_collected: number;
    pending_payments: number;
    refunded_amount: number;
    average_order_value: number;
  };
  series: Array<{ label: string; orders: number; revenue: number }>;
  sources: Array<{ source: string; orders: number; revenue: number }>;
  types: Array<{ type: string; orders: number; revenue: number }>;
  payments: Array<{ method: string; count: number; amount: number }>;
  categories: Array<{ category: string; units_sold: number; revenue: number }>;
  top_items: Array<{ food_item_id: string; food_name: string; quantity_sold: number; revenue: number }>;
  least_items: Array<{
    food_item_id: string;
    food_name: string;
    quantity_sold: number;
    revenue: number;
    last_sold_at: string | null;
  }>;
}

export interface FoodSalesRow {
  food_item_id: string;
  food_name: string;
  category_name: string;
  dietary_type: DietaryType;
  availability_status: AvailabilityStatus;
  quantity_ordered: number;
  quantity_sold: number;
  quantity_cancelled: number;
  revenue: number;
  order_count: number;
  avg_selling_price: number;
  last_sold_at: string | null;
}

export interface SoldOutHistoryRow {
  history_id: string;
  food_item_id: string;
  food_name: string;
  current_status: AvailabilityStatus;
  new_status: AvailabilityStatus;
  reason_type: "manual" | "inventory_stockout" | "scheduled";
  unavailable_from: string | null;
  unavailable_until: string | null;
  unavailable_minutes: number;
  quantity_sold_before_stockout: number;
  notes: string | null;
}

export interface StaffMemberRecord {
  key: string;
  staff_id: string | null;
  user_id: string | null;
  agent_id: string | null;
  employee_code: string | null;
  full_name: string;
  email: string;
  mobile: string | null;
  designation: string;
  shift_name: string;
  roles: AppRole[];
  is_active: boolean;
  created_at: string;
}
