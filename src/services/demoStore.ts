import { STANDARD_CATEGORIES } from "@/constants/menuCategories";
import { STAFF_ROLE_LABELS } from "@/constants/staffRoles";
import type {
  AppRole,
  AvailabilityStatus,
  Coupon,
  CustomerAddress,
  DeliveryAgent,
  DeliveryStatus,
  FoodCategory,
  FoodItem,
  FoodSalesRow,
  InventoryItem,
  InventoryMovementType,
  KitchenStatus,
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
import { getLocalDateString } from "@/utils/formatters";

const nowIso = () => new Date().toISOString();
const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();
const daysAgo = (d: number) => new Date(Date.now() - d * 86400_000).toISOString();

const DEMO_PROFILES: Record<AppRole, { profile: Profile; roles: AppRole[] }> = {
  customer: {
    profile: {
      id: "demo-customer-1",
      full_name: "Aarav Sharma",
      mobile: "+91 98765 11111",
      email: "aarav@customer.demo",
      avatar_url: null,
      loyalty_points: 240,
      is_active: true,
      created_at: daysAgo(45),
      updated_at: nowIso(),
    },
    roles: ["customer"],
  },
  super_admin: {
    profile: {
      id: "demo-superadmin-1",
      full_name: "Kavida Admin",
      mobile: "+91 98765 00001",
      email: "superadmin@spiceandember.demo",
      avatar_url: null,
      loyalty_points: 0,
      is_active: true,
      created_at: daysAgo(120),
      updated_at: nowIso(),
    },
    roles: ["super_admin", "admin", "cashier", "kitchen_staff"],
  },
  admin: {
    profile: {
      id: "demo-admin-1",
      full_name: "Meera Nair",
      mobile: "+91 98765 00002",
      email: "admin@spiceandember.demo",
      avatar_url: null,
      loyalty_points: 0,
      is_active: true,
      created_at: daysAgo(90),
      updated_at: nowIso(),
    },
    roles: ["admin", "cashier"],
  },
  cashier: {
    profile: {
      id: "demo-cashier-1",
      full_name: "Karthik Rao",
      mobile: "+91 98765 00003",
      email: "cashier@spiceandember.demo",
      avatar_url: null,
      loyalty_points: 0,
      is_active: true,
      created_at: daysAgo(60),
      updated_at: nowIso(),
    },
    roles: ["cashier"],
  },
  kitchen_staff: {
    profile: {
      id: "demo-kitchen-1",
      full_name: "Chef Arjun",
      mobile: "+91 98765 00004",
      email: "chef@spiceandember.demo",
      avatar_url: null,
      loyalty_points: 0,
      is_active: true,
      created_at: daysAgo(80),
      updated_at: nowIso(),
    },
    roles: ["kitchen_staff"],
  },
  delivery_agent: {
    profile: {
      id: "demo-agent-user-1",
      full_name: "Rohan Verma",
      mobile: "+91 98765 00005",
      email: "rohan.delivery@spiceandember.demo",
      avatar_url: null,
      loyalty_points: 0,
      is_active: true,
      created_at: daysAgo(50),
      updated_at: nowIso(),
    },
    roles: ["delivery_agent"],
  },
};

const CATEGORIES: FoodCategory[] = STANDARD_CATEGORIES.map((c) => ({
  id: c.id,
  name: c.name,
  slug: c.slug,
  description: c.description,
  image_url: null,
  sort_order: c.sort_order,
  is_active: true,
}));

const DEFAULT_CUSTOMS = (foodId: string) => [
  { id: `${foodId}-c1`, food_item_id: foodId, group_name: "Spice Level", option_name: "Mild", selection_type: "single" as const, is_required: true, additional_price: 0, is_available: true, sort_order: 1 },
  { id: `${foodId}-c2`, food_item_id: foodId, group_name: "Spice Level", option_name: "Medium", selection_type: "single" as const, is_required: true, additional_price: 0, is_available: true, sort_order: 2 },
  { id: `${foodId}-c3`, food_item_id: foodId, group_name: "Spice Level", option_name: "Extra Spicy", selection_type: "single" as const, is_required: true, additional_price: 0, is_available: true, sort_order: 3 },
  { id: `${foodId}-c4`, food_item_id: foodId, group_name: "Add-Ons", option_name: "Extra Cheese", selection_type: "multiple" as const, is_required: false, additional_price: 45, is_available: true, sort_order: 4 },
  { id: `${foodId}-c5`, food_item_id: foodId, group_name: "Add-Ons", option_name: "Mint Raita Dip", selection_type: "multiple" as const, is_required: false, additional_price: 30, is_available: true, sort_order: 5 },
];

const catById = (id: string) => CATEGORIES.find((c) => c.id === id);

const INITIAL_FOODS: FoodItem[] = [
  {
    id: "food-1",
    category_id: "cat-1",
    name: "Paneer Tikka Charcoal",
    slug: "paneer-tikka-charcoal",
    description: "Cottage cheese marinated in spiced hung curd, char-grilled with bell peppers and onions.",
    image_url: "https://images.unsplash.com/photo-1567188040759-fb8a883dc6d8?auto=format&fit=crop&w=800&q=80",
    dietary_type: "veg",
    current_price: 260,
    original_price: 290,
    prep_time_minutes: 18,
    available_quantity: 24,
    track_inventory: true,
    availability_status: "available",
    is_popular: true,
    is_todays_special: true,
    is_customizable: true,
    offer_label: "10% OFF",
    spice_level: "medium",
    sort_order: 1,
    is_archived: false,
    created_at: daysAgo(30),
    updated_at: nowIso(),
    food_categories: catById("cat-1"),
    food_customizations: DEFAULT_CUSTOMS("food-1"),
  },
  {
    id: "food-2",
    category_id: "cat-1",
    name: "Crispy Chicken 65",
    slug: "crispy-chicken-65",
    description: "South Indian style spiced fried chicken tossed with curry leaves and green chilies.",
    image_url: "https://images.unsplash.com/photo-1610057099443-fde8c4d50f91?auto=format&fit=crop&w=800&q=80",
    dietary_type: "non_veg",
    current_price: 295,
    original_price: null,
    prep_time_minutes: 18,
    available_quantity: 18,
    track_inventory: true,
    availability_status: "available",
    is_popular: true,
    is_todays_special: false,
    is_customizable: true,
    offer_label: null,
    spice_level: "hot",
    sort_order: 2,
    is_archived: false,
    created_at: daysAgo(30),
    updated_at: nowIso(),
    food_categories: catById("cat-1"),
    food_customizations: DEFAULT_CUSTOMS("food-2"),
  },
  {
    id: "food-3",
    category_id: "cat-2",
    name: "Butter Chicken Masala",
    slug: "butter-chicken-masala",
    description: "Tender tandoori chicken simmered in velvety tomato-cashew makhani gravy.",
    image_url: "https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=800&q=80",
    dietary_type: "non_veg",
    current_price: 360,
    original_price: 395,
    prep_time_minutes: 22,
    available_quantity: null,
    track_inventory: false,
    availability_status: "available",
    is_popular: true,
    is_todays_special: true,
    is_customizable: true,
    offer_label: "Chef Special",
    spice_level: "mild",
    sort_order: 3,
    is_archived: false,
    created_at: daysAgo(30),
    updated_at: nowIso(),
    food_categories: catById("cat-2"),
    food_customizations: DEFAULT_CUSTOMS("food-3"),
  },
  {
    id: "food-4",
    category_id: "cat-2",
    name: "Kadai Paneer",
    slug: "kadai-paneer",
    description: "Fresh paneer cubes tossed with roasted coriander seeds, capsicum, and tomato masala.",
    image_url: "https://images.unsplash.com/photo-1631452180519-c014fe946bc7?auto=format&fit=crop&w=800&q=80",
    dietary_type: "veg",
    current_price: 285,
    original_price: null,
    prep_time_minutes: 20,
    available_quantity: null,
    track_inventory: false,
    availability_status: "available",
    is_popular: true,
    is_todays_special: false,
    is_customizable: true,
    offer_label: null,
    spice_level: "medium",
    sort_order: 4,
    is_archived: false,
    created_at: daysAgo(30),
    updated_at: nowIso(),
    food_categories: catById("cat-2"),
    food_customizations: DEFAULT_CUSTOMS("food-4"),
  },
  {
    id: "food-5",
    category_id: "cat-3",
    name: "Hyderabadi Chicken Dum Biryani",
    slug: "hyderabadi-chicken-dum-biryani",
    description: "Long-grain basmati rice layered with saffron, mint, fried onions, and succulent chicken.",
    image_url: "https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=800&q=80",
    dietary_type: "non_veg",
    current_price: 340,
    original_price: 380,
    prep_time_minutes: 25,
    available_quantity: 14,
    track_inventory: true,
    availability_status: "available",
    is_popular: true,
    is_todays_special: true,
    is_customizable: true,
    offer_label: "Bestseller",
    spice_level: "medium",
    sort_order: 5,
    is_archived: false,
    created_at: daysAgo(30),
    updated_at: nowIso(),
    food_categories: catById("cat-3"),
    food_customizations: DEFAULT_CUSTOMS("food-5"),
  },
  {
    id: "food-6",
    category_id: "cat-3",
    name: "Subz Dum Biryani",
    slug: "subz-dum-biryani",
    description: "Garden vegetables and paneer slow-cooked on dum with aromatic whole spices and raita.",
    image_url: "https://images.unsplash.com/photo-1642821373181-696a54913e93?auto=format&fit=crop&w=800&q=80",
    dietary_type: "veg",
    current_price: 270,
    original_price: null,
    prep_time_minutes: 22,
    available_quantity: null,
    track_inventory: false,
    availability_status: "available",
    is_popular: false,
    is_todays_special: false,
    is_customizable: true,
    offer_label: null,
    spice_level: "medium",
    sort_order: 6,
    is_archived: false,
    created_at: daysAgo(30),
    updated_at: nowIso(),
    food_categories: catById("cat-3"),
    food_customizations: DEFAULT_CUSTOMS("food-6"),
  },
  {
    id: "food-7",
    category_id: "cat-3",
    name: "Masala Egg Biryani",
    slug: "masala-egg-biryani",
    description: "Spiced boiled eggs seared in masala and layered with fragrant saffron basmati rice.",
    image_url: "https://images.unsplash.com/photo-1589302168068-964664d93dc0?auto=format&fit=crop&w=800&q=80",
    dietary_type: "egg",
    current_price: 265,
    original_price: null,
    prep_time_minutes: 20,
    available_quantity: null,
    track_inventory: false,
    availability_status: "available",
    is_popular: true,
    is_todays_special: false,
    is_customizable: true,
    offer_label: null,
    spice_level: "medium",
    sort_order: 7,
    is_archived: false,
    created_at: daysAgo(30),
    updated_at: nowIso(),
    food_categories: catById("cat-3"),
    food_customizations: DEFAULT_CUSTOMS("food-7"),
  },
  {
    id: "food-8",
    category_id: "cat-4",
    name: "Ghee Jeera Basmati Rice",
    slug: "ghee-jeera-basmati-rice",
    description: "Fluffy aged basmati tempered with toasted cumin seeds and pure cow ghee.",
    image_url: "https://images.unsplash.com/photo-1596797038530-2c107229654b?auto=format&fit=crop&w=800&q=80",
    dietary_type: "veg",
    current_price: 160,
    original_price: null,
    prep_time_minutes: 12,
    available_quantity: null,
    track_inventory: false,
    availability_status: "available",
    is_popular: false,
    is_todays_special: false,
    is_customizable: false,
    offer_label: null,
    spice_level: "mild",
    sort_order: 8,
    is_archived: false,
    created_at: daysAgo(30),
    updated_at: nowIso(),
    food_categories: catById("cat-4"),
    food_customizations: [],
  },
  {
    id: "food-9",
    category_id: "cat-5",
    name: "Schezwan Hakka Noodles",
    slug: "schezwan-hakka-noodles",
    description: "High-flame wok-tossed noodles with crisp vegetables and house Schezwan chili oil.",
    image_url: "https://images.unsplash.com/photo-1585032226651-759b368d7246?auto=format&fit=crop&w=800&q=80",
    dietary_type: "veg",
    current_price: 210,
    original_price: null,
    prep_time_minutes: 15,
    available_quantity: null,
    track_inventory: false,
    availability_status: "available",
    is_popular: true,
    is_todays_special: false,
    is_customizable: false,
    offer_label: null,
    spice_level: "hot",
    sort_order: 9,
    is_archived: false,
    created_at: daysAgo(30),
    updated_at: nowIso(),
    food_categories: catById("cat-5"),
    food_customizations: [],
  },
  {
    id: "food-10",
    category_id: "cat-5",
    name: "Egg & Chicken Fried Rice",
    slug: "egg-chicken-fried-rice",
    description: "Classic street-style fried rice wok-tossed with scrambled egg, chicken, and spring onions.",
    image_url: "https://images.unsplash.com/photo-1603133872878-684f208fb84b?auto=format&fit=crop&w=800&q=80",
    dietary_type: "non_veg",
    current_price: 250,
    original_price: null,
    prep_time_minutes: 15,
    available_quantity: 0,
    track_inventory: true,
    availability_status: "out_of_stock",
    is_popular: false,
    is_todays_special: false,
    is_customizable: false,
    offer_label: null,
    spice_level: "medium",
    sort_order: 10,
    is_archived: false,
    created_at: daysAgo(30),
    updated_at: nowIso(),
    food_categories: catById("cat-5"),
    food_customizations: [],
  },
  {
    id: "food-11",
    category_id: "cat-6",
    name: "Garlic Butter Naan & Dal Tadka",
    slug: "garlic-naan-dal-tadka",
    description: "Two crisp tandoori garlic naans paired with smoky yellow lentil dal tadka.",
    image_url: "https://images.unsplash.com/photo-1626777552726-4a6b54c97e46?auto=format&fit=crop&w=800&q=80",
    dietary_type: "veg",
    current_price: 220,
    original_price: 250,
    prep_time_minutes: 18,
    available_quantity: null,
    track_inventory: false,
    availability_status: "available",
    is_popular: true,
    is_todays_special: true,
    is_customizable: false,
    offer_label: "Combo Deal",
    spice_level: "mild",
    sort_order: 11,
    is_archived: false,
    created_at: daysAgo(30),
    updated_at: nowIso(),
    food_categories: catById("cat-6"),
    food_customizations: [],
  },
  {
    id: "food-12",
    category_id: "cat-7",
    name: "Warm Gulab Jamun (2 Pcs)",
    slug: "warm-gulab-jamun",
    description: "Soft khoya dumplings soaked in cardamom and rose-water saffron syrup.",
    image_url: "https://images.unsplash.com/photo-1666190092159-3171cf0fbb12?auto=format&fit=crop&w=800&q=80",
    dietary_type: "veg",
    current_price: 110,
    original_price: null,
    prep_time_minutes: 8,
    available_quantity: null,
    track_inventory: false,
    availability_status: "available",
    is_popular: true,
    is_todays_special: false,
    is_customizable: false,
    offer_label: null,
    spice_level: "mild",
    sort_order: 12,
    is_archived: false,
    created_at: daysAgo(30),
    updated_at: nowIso(),
    food_categories: catById("cat-7"),
    food_customizations: [],
  },
  {
    id: "food-13",
    category_id: "cat-8",
    name: "Punjabi Mango Lassi",
    slug: "punjabi-mango-lassi",
    description: "Chilled thick yogurt blended with Alphonso mango pulp and crushed pistachios.",
    image_url: "https://images.unsplash.com/photo-1527661591475-527312dd65f5?auto=format&fit=crop&w=800&q=80",
    dietary_type: "veg",
    current_price: 130,
    original_price: null,
    prep_time_minutes: 5,
    available_quantity: null,
    track_inventory: false,
    availability_status: "available",
    is_popular: true,
    is_todays_special: false,
    is_customizable: false,
    offer_label: null,
    spice_level: "mild",
    sort_order: 13,
    is_archived: false,
    created_at: daysAgo(30),
    updated_at: nowIso(),
    food_categories: catById("cat-8"),
    food_customizations: [],
  },
  {
    id: "food-14",
    category_id: "cat-9",
    name: "Crispy Punjabi Samosa (2 Pcs)",
    slug: "crispy-punjabi-samosa",
    description: "Flaky golden pastry stuffed with spiced potatoes and green peas with chutneys.",
    image_url: "https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=800&q=80",
    dietary_type: "veg",
    current_price: 90,
    original_price: null,
    prep_time_minutes: 10,
    available_quantity: null,
    track_inventory: false,
    availability_status: "available",
    is_popular: false,
    is_todays_special: false,
    is_customizable: false,
    offer_label: null,
    spice_level: "medium",
    sort_order: 14,
    is_archived: false,
    created_at: daysAgo(30),
    updated_at: nowIso(),
    food_categories: catById("cat-9"),
    food_customizations: [],
  },
];

const INITIAL_AGENTS: DeliveryAgent[] = [
  {
    id: "agent-1",
    user_id: "demo-agent-user-1",
    full_name: "Rohan Verma",
    mobile: "+91 98765 00005",
    email: "rohan.delivery@spiceandember.demo",
    avatar_url: null,
    vehicle_type: "scooter",
    vehicle_registration: "KA-01-EM-4210",
    is_active: true,
    is_available: true,
    gps_consent_granted: true,
    current_lat: 12.9716,
    current_lng: 77.5946,
    location_updated_at: nowIso(),
    total_deliveries: 148,
  },
  {
    id: "agent-2",
    user_id: "demo-agent-user-2",
    full_name: "Vikram Singh",
    mobile: "+91 98765 00006",
    email: "vikram.delivery@spiceandember.demo",
    avatar_url: null,
    vehicle_type: "bike",
    vehicle_registration: "KA-05-JK-8832",
    is_active: true,
    is_available: true,
    gps_consent_granted: false,
    current_lat: null,
    current_lng: null,
    location_updated_at: null,
    total_deliveries: 92,
  },
];

const INITIAL_ORDERS: Order[] = [
  {
    id: "ord-demo-1",
    order_number: "ORD-20261224-0001",
    token_number: "T-001",
    customer_id: "demo-customer-1",
    guest_name: "Aarav Sharma",
    guest_phone: "+91 98765 11111",
    guest_email: "aarav@customer.demo",
    order_source: "online",
    order_type: "delivery",
    table_id: null,
    table_number: null,
    guest_count: null,
    pickup_time: null,
    delivery_address_snapshot: {
      label: "Home",
      recipient_name: "Aarav Sharma",
      mobile: "+91 98765 11111",
      address_line: "108 Residency View Apts, Indiranagar",
      landmark: "Near Metro Station",
      city: "Bengaluru",
      pin_code: "560038",
      lat: 12.9784,
      lng: 77.6408,
    },
    subtotal: 600,
    discount_amount: 0,
    coupon_code: null,
    tax_amount: 30,
    delivery_charge: 0,
    total_amount: 630,
    amount_paid: 630,
    payment_method: "razorpay",
    payment_status: "successful",
    order_status: "out_for_delivery",
    special_instructions: "Extra mint chutney please",
    cancellation_reason: null,
    estimated_delivery_at: hoursAgo(-0.25),
    created_by: "demo-customer-1",
    created_at: hoursAgo(0.6),
    completed_at: null,
    cancelled_at: null,
    kitchen_orders: { kitchen_status: "ready", ready_at: hoursAgo(0.2) },
    delivery_assignments: [
      { id: "da-1", status: "out_for_delivery", delivery_agents: INITIAL_AGENTS[0] },
    ],
    order_items: [
      {
        id: "oi-1",
        order_id: "ord-demo-1",
        food_item_id: "food-5",
        food_name: "Hyderabadi Chicken Dum Biryani",
        category_name: "Biryani",
        dietary_type: "non_veg",
        purchased_unit_price: 340,
        customization_total: 0,
        quantity: 1,
        customizations: [],
        special_instructions: null,
        item_total: 340,
      },
      {
        id: "oi-2",
        order_id: "ord-demo-1",
        food_item_id: "food-1",
        food_name: "Paneer Tikka Charcoal",
        category_name: "Starters",
        dietary_type: "veg",
        purchased_unit_price: 260,
        customization_total: 0,
        quantity: 1,
        customizations: [],
        special_instructions: null,
        item_total: 260,
      },
    ],
  },
  {
    id: "ord-demo-2",
    order_number: "ORD-20261224-0002",
    token_number: "T-002",
    customer_id: null,
    guest_name: "Walk-in Family (Table T3)",
    guest_phone: "+91 99001 22334",
    guest_email: null,
    order_source: "admin_pos",
    order_type: "dine_in",
    table_id: "tbl-3",
    table_number: "T3",
    guest_count: 4,
    pickup_time: null,
    delivery_address_snapshot: null,
    subtotal: 645,
    discount_amount: 0,
    coupon_code: null,
    tax_amount: 32.25,
    delivery_charge: 0,
    total_amount: 677.25,
    amount_paid: 677.25,
    payment_method: "upi",
    payment_status: "successful",
    order_status: "preparing",
    special_instructions: "Serve starters first",
    cancellation_reason: null,
    estimated_delivery_at: hoursAgo(-0.2),
    created_by: "demo-cashier-1",
    created_at: hoursAgo(0.3),
    completed_at: null,
    cancelled_at: null,
    kitchen_orders: { kitchen_status: "preparing", ready_at: null },
    order_items: [
      {
        id: "oi-3",
        order_id: "ord-demo-2",
        food_item_id: "food-3",
        food_name: "Butter Chicken Masala",
        category_name: "Main Course",
        dietary_type: "non_veg",
        purchased_unit_price: 360,
        customization_total: 0,
        quantity: 1,
        customizations: [],
        special_instructions: null,
        item_total: 360,
      },
      {
        id: "oi-4",
        order_id: "ord-demo-2",
        food_item_id: "food-4",
        food_name: "Kadai Paneer",
        category_name: "Main Course",
        dietary_type: "veg",
        purchased_unit_price: 285,
        customization_total: 0,
        quantity: 1,
        customizations: [],
        special_instructions: null,
        item_total: 285,
      },
    ],
  },
  {
    id: "ord-demo-3",
    order_number: "ORD-20261224-0003",
    token_number: "T-003",
    customer_id: null,
    guest_name: "Priya Menon",
    guest_phone: "+91 98450 55667",
    guest_email: null,
    order_source: "manual_counter",
    order_type: "takeaway",
    table_id: null,
    table_number: null,
    guest_count: null,
    pickup_time: hoursAgo(-0.1),
    delivery_address_snapshot: null,
    subtotal: 400,
    discount_amount: 0,
    coupon_code: null,
    tax_amount: 20,
    delivery_charge: 0,
    total_amount: 420,
    amount_paid: 420,
    payment_method: "cash",
    payment_status: "cash_collected",
    order_status: "picked_up",
    special_instructions: null,
    cancellation_reason: null,
    estimated_delivery_at: hoursAgo(1.5),
    created_by: "demo-cashier-1",
    created_at: hoursAgo(2),
    completed_at: hoursAgo(1.4),
    cancelled_at: null,
    kitchen_orders: { kitchen_status: "completed", ready_at: hoursAgo(1.5) },
    order_items: [
      {
        id: "oi-5",
        order_id: "ord-demo-3",
        food_item_id: "food-6",
        food_name: "Subz Dum Biryani",
        category_name: "Biryani",
        dietary_type: "veg",
        purchased_unit_price: 270,
        customization_total: 0,
        quantity: 1,
        customizations: [],
        special_instructions: null,
        item_total: 270,
      },
      {
        id: "oi-6",
        order_id: "ord-demo-3",
        food_item_id: "food-13",
        food_name: "Punjabi Mango Lassi",
        category_name: "Beverages",
        dietary_type: "veg",
        purchased_unit_price: 130,
        customization_total: 0,
        quantity: 1,
        customizations: [],
        special_instructions: null,
        item_total: 130,
      },
    ],
  },
  {
    id: "ord-demo-4",
    order_number: "ORD-20261221-0018",
    token_number: "T-018",
    customer_id: "demo-customer-1",
    guest_name: "Aarav Sharma",
    guest_phone: "+91 98765 11111",
    guest_email: "aarav@customer.demo",
    order_source: "online",
    order_type: "delivery",
    table_id: null,
    table_number: null,
    guest_count: null,
    pickup_time: null,
    delivery_address_snapshot: {
      label: "Home",
      recipient_name: "Aarav Sharma",
      mobile: "+91 98765 11111",
      address_line: "108 Residency View Apts, Indiranagar",
      landmark: "Near Metro Station",
      city: "Bengaluru",
      pin_code: "560038",
      lat: null,
      lng: null,
    },
    subtotal: 680,
    discount_amount: 50,
    coupon_code: "FLAT50",
    tax_amount: 31.5,
    delivery_charge: 0,
    total_amount: 661.5,
    amount_paid: 661.5,
    payment_method: "razorpay",
    payment_status: "successful",
    order_status: "delivered",
    special_instructions: null,
    cancellation_reason: null,
    estimated_delivery_at: daysAgo(3),
    created_by: "demo-customer-1",
    created_at: daysAgo(3),
    completed_at: daysAgo(3),
    cancelled_at: null,
    kitchen_orders: { kitchen_status: "completed", ready_at: daysAgo(3) },
    order_items: [
      {
        id: "oi-7",
        order_id: "ord-demo-4",
        food_item_id: "food-5",
        food_name: "Hyderabadi Chicken Dum Biryani",
        category_name: "Biryani",
        dietary_type: "non_veg",
        purchased_unit_price: 340,
        customization_total: 0,
        quantity: 2,
        customizations: [],
        special_instructions: null,
        item_total: 680,
      },
    ],
  },
];

const INITIAL_TABLES: RestaurantTable[] = [
  { id: "tbl-1", table_number: "T1", label: "Window Booth 1", capacity: 2, qr_token: "demo-t1", status: "available", is_active: true },
  { id: "tbl-2", table_number: "T2", label: "Window Booth 2", capacity: 2, qr_token: "demo-t2", status: "available", is_active: true },
  { id: "tbl-3", table_number: "T3", label: "Family Table 3", capacity: 4, qr_token: "demo-t3", status: "occupied", is_active: true },
  { id: "tbl-4", table_number: "T4", label: "Family Table 4", capacity: 4, qr_token: "demo-t4", status: "available", is_active: true },
  { id: "tbl-5", table_number: "T5", label: "Center Table 5", capacity: 6, qr_token: "demo-t5", status: "reserved", is_active: true },
];

const INITIAL_COUPONS: Coupon[] = [
  {
    id: "cpn-1",
    code: "WELCOME20",
    title: "20% Off Your Order",
    description: "Get 20% off up to ₹150 on orders above ₹299",
    discount_type: "percentage",
    discount_value: 20,
    max_discount: 150,
    min_order_value: 299,
    scope: "all",
    target_category_id: null,
    target_food_item_id: null,
    usage_limit: null,
    per_customer_limit: 5,
    times_used: 18,
    starts_at: daysAgo(60),
    expires_at: null,
    is_active: true,
  },
  {
    id: "cpn-2",
    code: "FLAT50",
    title: "Flat ₹50 Off",
    description: "Instant ₹50 savings on orders above ₹249",
    discount_type: "fixed",
    discount_value: 50,
    max_discount: 50,
    min_order_value: 249,
    scope: "all",
    target_category_id: null,
    target_food_item_id: null,
    usage_limit: null,
    per_customer_limit: 3,
    times_used: 24,
    starts_at: daysAgo(40),
    expires_at: null,
    is_active: true,
  },
];

const INITIAL_INVENTORY: InventoryItem[] = [
  { id: "inv-1", name: "Basmati Rice Aged", sku: "ING-RICE-01", unit: "kg", current_stock: 42, reorder_level: 10, cost_per_unit: 110, supplier_name: "Deccan Grains Co.", supplier_contact: "+91 98000 11111", is_active: true, last_restocked_at: daysAgo(2) },
  { id: "inv-2", name: "Fresh Paneer Block", sku: "ING-PAN-01", unit: "kg", current_stock: 16, reorder_level: 5, cost_per_unit: 320, supplier_name: "Nandini Dairy", supplier_contact: "+91 98000 22222", is_active: true, last_restocked_at: daysAgo(1) },
  { id: "inv-3", name: "Chicken Boneless", sku: "ING-CHK-01", unit: "kg", current_stock: 4.5, reorder_level: 6, cost_per_unit: 280, supplier_name: "FreshFarm Poultry", supplier_contact: "+91 98000 33333", is_active: true, last_restocked_at: daysAgo(2) },
  { id: "inv-4", name: "Farm Eggs", sku: "ING-EGG-01", unit: "pcs", current_stock: 165, reorder_level: 30, cost_per_unit: 7.5, supplier_name: "FreshFarm Poultry", supplier_contact: "+91 98000 33333", is_active: true, last_restocked_at: daysAgo(1) },
];

const INITIAL_ADDRESSES: CustomerAddress[] = [
  {
    id: "addr-1",
    user_id: "demo-customer-1",
    label: "Home",
    recipient_name: "Aarav Sharma",
    mobile: "+91 98765 11111",
    address_line: "108 Residency View Apts, 100 Feet Road, Indiranagar",
    landmark: "Near Metro Station",
    city: "Bengaluru",
    pin_code: "560038",
    lat: 12.9784,
    lng: 77.6408,
    is_default: true,
  },
];

const INITIAL_SOLD_OUT: SoldOutHistoryRow[] = [
  {
    history_id: "so-1",
    food_item_id: "food-10",
    food_name: "Egg & Chicken Fried Rice",
    current_status: "out_of_stock",
    new_status: "out_of_stock",
    reason_type: "inventory_stockout",
    unavailable_from: hoursAgo(3),
    unavailable_until: null,
    unavailable_minutes: 180,
    quantity_sold_before_stockout: 11,
    notes: "Auto-marked out of stock when portion count reached 0",
  },
];

const DEMO_ACCOUNTS_STORAGE_KEY = "rms_preview_accounts_v1";

interface RegisteredDemoAccount {
  profile: Profile;
  password: string;
  roles: AppRole[];
}

class DemoStore {
  categories: FoodCategory[] = [...CATEGORIES];
  foods: FoodItem[] = INITIAL_FOODS.map((f) => ({ ...f }));
  orders: Order[] = INITIAL_ORDERS.map((o) => ({ ...o }));
  tables: RestaurantTable[] = INITIAL_TABLES.map((t) => ({ ...t }));
  coupons: Coupon[] = INITIAL_COUPONS.map((c) => ({ ...c }));
  inventory: InventoryItem[] = INITIAL_INVENTORY.map((i) => ({ ...i }));
  agents: DeliveryAgent[] = INITIAL_AGENTS.map((a) => ({ ...a }));
  staffMembers: StaffMemberRecord[] = [
    {
      key: DEMO_PROFILES.super_admin.profile.id,
      staff_id: "stf-1",
      user_id: DEMO_PROFILES.super_admin.profile.id,
      agent_id: null,
      employee_code: "EMP-001",
      full_name: DEMO_PROFILES.super_admin.profile.full_name,
      email: DEMO_PROFILES.super_admin.profile.email,
      mobile: DEMO_PROFILES.super_admin.profile.mobile,
      designation: "Super Admin",
      shift_name: "General",
      roles: [...DEMO_PROFILES.super_admin.roles],
      is_active: true,
      created_at: daysAgo(120),
    },
    {
      key: DEMO_PROFILES.admin.profile.id,
      staff_id: "stf-2",
      user_id: DEMO_PROFILES.admin.profile.id,
      agent_id: null,
      employee_code: "EMP-002",
      full_name: DEMO_PROFILES.admin.profile.full_name,
      email: DEMO_PROFILES.admin.profile.email,
      mobile: DEMO_PROFILES.admin.profile.mobile,
      designation: "Restaurant Manager",
      shift_name: "General",
      roles: [...DEMO_PROFILES.admin.roles],
      is_active: true,
      created_at: daysAgo(90),
    },
    {
      key: DEMO_PROFILES.cashier.profile.id,
      staff_id: "stf-3",
      user_id: DEMO_PROFILES.cashier.profile.id,
      agent_id: null,
      employee_code: "EMP-003",
      full_name: DEMO_PROFILES.cashier.profile.full_name,
      email: DEMO_PROFILES.cashier.profile.email,
      mobile: DEMO_PROFILES.cashier.profile.mobile,
      designation: "Cashier",
      shift_name: "Morning",
      roles: [...DEMO_PROFILES.cashier.roles],
      is_active: true,
      created_at: daysAgo(60),
    },
    {
      key: DEMO_PROFILES.kitchen_staff.profile.id,
      staff_id: "stf-4",
      user_id: DEMO_PROFILES.kitchen_staff.profile.id,
      agent_id: null,
      employee_code: "EMP-004",
      full_name: DEMO_PROFILES.kitchen_staff.profile.full_name,
      email: DEMO_PROFILES.kitchen_staff.profile.email,
      mobile: DEMO_PROFILES.kitchen_staff.profile.mobile,
      designation: "Head Chef",
      shift_name: "Morning",
      roles: [...DEMO_PROFILES.kitchen_staff.roles],
      is_active: true,
      created_at: daysAgo(80),
    },
  ];
  addresses: CustomerAddress[] = INITIAL_ADDRESSES.map((a) => ({ ...a }));
  soldOutHistory: SoldOutHistoryRow[] = [...INITIAL_SOLD_OUT];
  favorites: string[] = ["food-1", "food-5"];
  tokenSeq = 4;
  settings: RestaurantSettings | null = null;

  private loadRegisteredAccounts(): RegisteredDemoAccount[] {
    try {
      const raw = localStorage.getItem(DEMO_ACCOUNTS_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as RegisteredDemoAccount[]) : [];
    } catch {
      return [];
    }
  }

  private saveRegisteredAccounts(accounts: RegisteredDemoAccount[]) {
    try {
      localStorage.setItem(DEMO_ACCOUNTS_STORAGE_KEY, JSON.stringify(accounts));
    } catch {
      // Ignore storage errors
    }
  }

  getDemoUser(role: AppRole) {
    return DEMO_PROFILES[role];
  }

  registerCustomer(params: {
    full_name: string;
    mobile: string;
    email: string;
    password: string;
  }): { profile: Profile; roles: AppRole[] } {
    const email = params.email.trim().toLowerCase();
    const accounts = this.loadRegisteredAccounts();

    const existsInRegistered = accounts.some(
      (a) => a.profile.email.trim().toLowerCase() === email,
    );
    const existsInSeeded = Object.values(DEMO_PROFILES).some(
      (d) => d.profile.email.trim().toLowerCase() === email,
    );

    if (existsInRegistered || existsInSeeded) {
      throw new Error("An account with this email already exists. Please sign in instead.");
    }

    const profile: Profile = {
      id: `demo-cust-${Date.now()}`,
      full_name: params.full_name.trim(),
      mobile: params.mobile.trim(),
      email,
      avatar_url: null,
      loyalty_points: 0,
      is_active: true,
      created_at: nowIso(),
      updated_at: nowIso(),
    };
    const roles: AppRole[] = ["customer"];
    accounts.push({ profile, password: params.password, roles });
    this.saveRegisteredAccounts(accounts);
    return { profile, roles };
  }

  loginWithEmail(emailInput: string, password: string): { profile: Profile; roles: AppRole[] } {
    const email = emailInput.trim().toLowerCase();
    const accounts = this.loadRegisteredAccounts();
    const registered = accounts.find(
      (a) => a.profile.email.trim().toLowerCase() === email,
    );
    if (registered) {
      if (registered.password !== password) {
        throw new Error("Invalid email or password");
      }
      if (registered.roles.some((r) => r !== "customer")) {
        this.markStaffActiveByEmail(email);
        registered.profile = { ...registered.profile, is_active: true };
        this.saveRegisteredAccounts(accounts);
      }
      return { profile: registered.profile, roles: registered.roles };
    }

    const seeded = Object.values(DEMO_PROFILES).find(
      (d) => d.profile.email.trim().toLowerCase() === email,
    );
    if (seeded) {
      if (password !== "demo123" && password !== "password123") {
        throw new Error("Invalid email or password (hint: demo123 for seeded demo accounts)");
      }
      if (seeded.roles.some((r) => r !== "customer")) {
        this.markStaffActiveByEmail(email);
        return { profile: { ...seeded.profile, is_active: true }, roles: seeded.roles };
      }
      return seeded;
    }

    throw new Error("No account found with this email. Please create an account first.");
  }

  getDirectory(): Profile[] {
    const seeded = Object.values(DEMO_PROFILES).map((d) => d.profile);
    const registered = this.loadRegisteredAccounts().map((a) => a.profile);
    return [...registered, ...seeded];
  }

  nextOrderIds() {
    const seq = this.tokenSeq++;
    const datePart = getLocalDateString("Asia/Kolkata").replace(/-/g, "");
    return {
      order_number: `ORD-${datePart}-${String(seq).padStart(4, "0")}`,
      token_number: `T-${String(seq).padStart(3, "0")}`,
    };
  }

  placeOrder(params: {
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
    items: Array<{
      food_item_id: string;
      quantity: number;
      customization_ids: string[];
      special_instructions?: string;
    }>;
    payments?: Array<{
      payment_method: PaymentMethod;
      amount: number;
      mark_collected: boolean;
    }>;
    settings: RestaurantSettings;
  }) {
    const { order_number, token_number } = this.nextOrderIds();
    const orderId = `ord-demo-${Date.now()}`;
    let subtotal = 0;

    const orderItems = params.items.map((it, idx) => {
      const food = this.foods.find((f) => f.id === it.food_item_id)!;
      const selectedCust = (food.food_customizations ?? []).filter((c) =>
        it.customization_ids.includes(c.id),
      );
      const custTotal = selectedCust.reduce((s, c) => s + Number(c.additional_price), 0);
      const lineTotal = Number(((food.current_price + custTotal) * it.quantity).toFixed(2));
      subtotal += lineTotal;
      return {
        id: `oi-${Date.now()}-${idx}`,
        order_id: orderId,
        food_item_id: food.id,
        food_name: food.name,
        category_name: food.food_categories?.name ?? "Menu",
        dietary_type: food.dietary_type,
        purchased_unit_price: food.current_price,
        customization_total: custTotal,
        quantity: it.quantity,
        customizations: selectedCust.map((c) => ({
          id: c.id,
          group_name: c.group_name,
          option_name: c.option_name,
          additional_price: c.additional_price,
        })),
        special_instructions: it.special_instructions ?? null,
        item_total: lineTotal,
      };
    });

    const discount = Math.min(subtotal, params.manualDiscount ?? 0);
    const taxable = Math.max(0, subtotal - discount);
    const tax = Number(((taxable * params.settings.tax_rate_percent) / 100).toFixed(2));
    const deliveryCharge =
      params.orderType === "delivery"
        ? params.settings.free_delivery_above !== null && subtotal >= params.settings.free_delivery_above
          ? 0
          : Number(params.settings.delivery_charge)
        : 0;
    const total = Number((taxable + tax + deliveryCharge).toFixed(2));

    const paidAmt = (params.payments ?? [])
      .filter((p) => p.mark_collected)
      .reduce((s, p) => s + Number(p.amount), 0);
    const primaryMethod: PaymentMethod =
      params.payments?.[0]?.payment_method ?? (params.orderType === "delivery" ? "cod" : "cash");
    const payStatus =
      paidAmt >= total && total > 0
        ? primaryMethod === "cash" || primaryMethod === "cod"
          ? "cash_collected"
          : "successful"
        : paidAmt > 0
          ? "partially_paid"
          : "pending";

    const newOrder: Order = {
      id: orderId,
      order_number,
      token_number,
      customer_id: params.customerId ?? null,
      guest_name: params.guestName || "Walk-in Guest",
      guest_phone: params.guestPhone ?? null,
      guest_email: params.guestEmail ?? null,
      order_source: params.orderSource,
      order_type: params.orderType,
      table_id: params.tableId ?? null,
      table_number: params.tableNumber ?? null,
      guest_count: params.guestCount ?? null,
      pickup_time: params.pickupTime ?? null,
      delivery_address_snapshot: (params.deliveryAddress as Order["delivery_address_snapshot"]) ?? null,
      subtotal,
      discount_amount: discount,
      coupon_code: params.couponCode ?? null,
      tax_amount: tax,
      delivery_charge: deliveryCharge,
      total_amount: total,
      amount_paid: Math.min(total, paidAmt),
      payment_method: primaryMethod,
      payment_status: payStatus,
      order_status: params.orderSource === "online" ? "placed" : "confirmed",
      special_instructions: params.specialInstructions ?? null,
      cancellation_reason: null,
      estimated_delivery_at: new Date(Date.now() + 30 * 60_000).toISOString(),
      created_by: params.customerId ?? "demo-cashier-1",
      created_at: nowIso(),
      completed_at: null,
      cancelled_at: null,
      order_items: orderItems,
      kitchen_orders: { kitchen_status: "new", ready_at: null },
    };

    this.orders = [newOrder, ...this.orders];
    return {
      order_id: newOrder.id,
      order_number: newOrder.order_number,
      token_number: newOrder.token_number,
      total_amount: newOrder.total_amount,
      payment_status: newOrder.payment_status,
      deduplicated: false,
    };
  }

  transitionOrder(orderId: string, next: OrderStatus, reason?: string) {
    this.orders = this.orders.map((o) => {
      if (o.id !== orderId) return o;
      const done = ["delivered", "picked_up", "completed"].includes(next);
      return {
        ...o,
        order_status: next,
        cancellation_reason: reason ?? o.cancellation_reason,
        completed_at: done ? nowIso() : o.completed_at,
        cancelled_at: next === "cancelled" ? nowIso() : o.cancelled_at,
        kitchen_orders: o.kitchen_orders
          ? {
              ...o.kitchen_orders,
              kitchen_status:
                next === "confirmed"
                  ? "accepted"
                  : next === "preparing"
                    ? "preparing"
                    : next === "ready"
                      ? "ready"
                      : next === "cancelled"
                        ? "cancelled"
                        : done
                          ? "completed"
                          : o.kitchen_orders.kitchen_status,
            }
          : null,
      };
    });
  }

  updateKitchen(orderId: string, ks: KitchenStatus) {
    const existing = this.orders.find((o) => o.id === orderId);
    if (ks === "completed" && existing?.order_type === "delivery") {
      this.orders = this.orders.map((o) =>
        o.id !== orderId
          ? o
          : {
              ...o,
              order_status:
                o.order_status === "out_for_delivery" || o.order_status === "delivered"
                  ? o.order_status
                  : "ready",
              kitchen_orders: o.kitchen_orders
                ? { ...o.kitchen_orders, kitchen_status: "completed" }
                : null,
            },
      );
      return;
    }
    const mapped: Record<KitchenStatus, OrderStatus> = {
      new: "placed",
      accepted: "confirmed",
      preparing: "preparing",
      ready: "ready",
      completed: "completed",
      cancelled: "cancelled",
    };
    this.transitionOrder(orderId, mapped[ks]);
  }

  recordPayment(orderId: string, method: PaymentMethod, amount: number): boolean {
    let autoDelivered = false;
    this.orders = this.orders.map((o) => {
      if (o.id !== orderId) return o;
      const paid = Math.min(o.total_amount, Number(o.amount_paid) + amount);
      const status =
        paid >= o.total_amount
          ? method === "cash" || method === "cod"
            ? "cash_collected"
            : "successful"
          : "partially_paid";
      const shouldDeliver =
        o.order_type === "delivery" &&
        (method === "cash" || method === "cod") &&
        paid >= o.total_amount &&
        o.order_status === "out_for_delivery";
      if (shouldDeliver) autoDelivered = true;
      return {
        ...o,
        amount_paid: paid,
        payment_method: method,
        payment_status: status,
        order_status: shouldDeliver ? "delivered" : o.order_status,
        completed_at: shouldDeliver ? (o.completed_at ?? nowIso()) : o.completed_at,
        delivery_assignments: shouldDeliver
          ? (o.delivery_assignments ?? []).map((a) => ({ ...a, status: "delivered" }))
          : o.delivery_assignments,
      };
    });
    return autoDelivered;
  }

  assignAgent(orderId: string, agentId: string) {
    const agent = this.agents.find((a) => a.id === agentId) ?? null;
    if (!agent) return;
    this.orders = this.orders.map((o) =>
      o.id === orderId
        ? {
            ...o,
            order_status: o.order_status !== "delivered" ? "out_for_delivery" : o.order_status,
            delivery_assignments: [
              { id: `da-${Date.now()}`, status: "out_for_delivery", delivery_agents: agent },
            ],
          }
        : o,
    );
  }

  updateDelivery(orderId: string, ds: DeliveryStatus) {
    this.orders = this.orders.map((o) => {
      if (o.id !== orderId) return o;
      return {
        ...o,
        order_status:
          ds === "out_for_delivery"
            ? "out_for_delivery"
            : ds === "delivered"
              ? "delivered"
              : o.order_status,
        completed_at: ds === "delivered" ? nowIso() : o.completed_at,
        delivery_assignments: (o.delivery_assignments ?? []).map((a) => ({ ...a, status: ds })),
      };
    });
  }

  deleteAgent(agentId: string) {
    const hasActive = this.orders.some(
      (o) =>
        !["delivered", "completed", "picked_up", "cancelled"].includes(o.order_status) &&
        o.delivery_assignments?.some(
          (a) =>
            a.delivery_agents?.id === agentId &&
            !["delivered", "cancelled"].includes(a.status),
        ),
    );
    if (hasActive) {
      throw new Error(
        "Cannot delete delivery agent with active deliveries. Reassign or complete those orders first.",
      );
    }
    this.agents = this.agents.filter((a) => a.id !== agentId);
    this.orders = this.orders.map((o) => ({
      ...o,
      delivery_assignments: o.delivery_assignments?.map((a) =>
        a.delivery_agents?.id === agentId ? { ...a, delivery_agents: null } : a,
      ),
    }));
  }

  setFoodAvailability(foodId: string, status: AvailabilityStatus) {
    const item = this.foods.find((f) => f.id === foodId);
    if (!item) return;
    if (status !== "available") {
      this.soldOutHistory = [
        {
          history_id: `so-${Date.now()}`,
          food_item_id: item.id,
          food_name: item.name,
          current_status: status,
          new_status: status,
          reason_type: "manual",
          unavailable_from: nowIso(),
          unavailable_until: null,
          unavailable_minutes: 1,
          quantity_sold_before_stockout: 4,
          notes: "Toggled in Preview Menu Management",
        },
        ...this.soldOutHistory,
      ];
    }
    this.foods = this.foods.map((f) =>
      f.id === foodId ? { ...f, availability_status: status } : f,
    );
  }

  saveFoodItem(item: Partial<FoodItem> & { category_id: string; name: string }): FoodItem {
    const matchedCat =
      this.categories.find((c) => c.id === item.category_id || c.slug === item.category_id) ??
      this.categories.find((c) => c.slug === "general") ??
      this.categories[0];

    const resolvedCategoryId = matchedCat?.id ?? item.category_id;
    const now = nowIso();

    if (item.id) {
      let updated: FoodItem | null = null;
      this.foods = this.foods.map((existing) => {
        if (existing.id !== item.id) return existing;
        updated = {
          ...existing,
          ...item,
          category_id: resolvedCategoryId,
          food_categories: matchedCat,
          updated_at: now,
        };
        return updated;
      });
      if (updated) return updated;
    }

    const created: FoodItem = {
      id: `food-${Date.now()}`,
      category_id: resolvedCategoryId,
      name: item.name.trim(),
      slug:
        item.slug ||
        `${item.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now().toString().slice(-4)}`,
      description: item.description ?? "",
      image_url: item.image_url ?? null,
      dietary_type: item.dietary_type ?? "veg",
      current_price: Number(item.current_price ?? 0),
      original_price: item.original_price ?? null,
      prep_time_minutes: Number(item.prep_time_minutes ?? 15),
      available_quantity: item.available_quantity ?? null,
      track_inventory: Boolean(item.track_inventory),
      availability_status: item.availability_status ?? "available",
      is_popular: Boolean(item.is_popular),
      is_todays_special: Boolean(item.is_todays_special),
      is_customizable: Boolean(item.is_customizable),
      offer_label: item.offer_label ?? null,
      spice_level: item.spice_level ?? "medium",
      sort_order: this.foods.length + 1,
      is_archived: false,
      created_at: now,
      updated_at: now,
      food_categories: matchedCat,
      food_customizations: [],
    };
    this.foods = [created, ...this.foods];
    return created;
  }

  archiveFoodItem(foodId: string) {
    this.foods = this.foods.map((f) =>
      f.id === foodId ? { ...f, is_archived: true, updated_at: nowIso() } : f,
    );
  }

  adjustInventory(invId: string, type: InventoryMovementType, qty: number) {
    this.inventory = this.inventory.map((i) => {
      if (i.id !== invId) return i;
      const delta = type === "addition" || type === "reversal" ? Math.abs(qty) : -Math.abs(qty);
      return { ...i, current_stock: Math.max(0, Number(i.current_stock) + delta) };
    });
  }

  getSalesAnalytics(granularity: "day" | "month" | "year", targetDate: string): SalesAnalyticsPayload {
    const valid = this.orders.filter((o) => {
      const d = o.created_at.slice(0, 10);
      if (granularity === "day") return d === targetDate || d === getLocalDateString("Asia/Kolkata");
      if (granularity === "month") return d.slice(0, 7) === targetDate.slice(0, 7);
      return d.slice(0, 4) === targetDate.slice(0, 4);
    });

    const nonCancelled = valid.filter((o) => o.order_status !== "cancelled");
    const netSales = nonCancelled.reduce((s, o) => s + Number(o.total_amount), 0);
    const grossSales = nonCancelled.reduce((s, o) => s + Number(o.subtotal), 0);
    const discounts = nonCancelled.reduce((s, o) => s + Number(o.discount_amount), 0);
    const taxes = nonCancelled.reduce((s, o) => s + Number(o.tax_amount), 0);
    const deliveryCharges = nonCancelled.reduce((s, o) => s + Number(o.delivery_charge), 0);
    const units = nonCancelled.reduce(
      (s, o) => s + (o.order_items ?? []).reduce((a, it) => a + it.quantity, 0),
      0,
    );

    const cashCollected = nonCancelled
      .filter((o) => ["cash", "cod"].includes(o.payment_method) && ["cash_collected", "successful"].includes(o.payment_status))
      .reduce((s, o) => s + Number(o.amount_paid), 0);
    const onlineCollected = nonCancelled
      .filter((o) => !["cash", "cod"].includes(o.payment_method) && ["cash_collected", "successful"].includes(o.payment_status))
      .reduce((s, o) => s + Number(o.amount_paid), 0);
    const pendingPayments = nonCancelled.reduce(
      (s, o) => s + Math.max(0, Number(o.total_amount) - Number(o.amount_paid)),
      0,
    );

    const itemStats = new Map<string, { food_item_id: string; food_name: string; quantity_sold: number; revenue: number }>();
    for (const o of nonCancelled) {
      for (const it of o.order_items ?? []) {
        const key = it.food_item_id ?? it.food_name;
        const cur = itemStats.get(key) ?? {
          food_item_id: key,
          food_name: it.food_name,
          quantity_sold: 0,
          revenue: 0,
        };
        cur.quantity_sold += it.quantity;
        cur.revenue += Number(it.item_total);
        itemStats.set(key, cur);
      }
    }

    const sortedItems = Array.from(itemStats.values()).sort((a, b) => b.quantity_sold - a.quantity_sold);

    return {
      granularity,
      window_start: targetDate,
      window_end: targetDate,
      summary: {
        total_orders: valid.length,
        completed_orders: valid.filter((o) => ["delivered", "picked_up", "completed"].includes(o.order_status)).length,
        pending_orders: valid.filter((o) => !["delivered", "picked_up", "completed", "cancelled"].includes(o.order_status)).length,
        cancelled_orders: valid.filter((o) => o.order_status === "cancelled").length,
        total_food_units_sold: units,
        gross_sales: grossSales,
        discounts,
        taxes,
        delivery_charges: deliveryCharges,
        net_sales: netSales,
        cash_collected: cashCollected,
        online_collected: onlineCollected,
        pending_payments: pendingPayments,
        refunded_amount: 0,
        average_order_value: nonCancelled.length ? Number((netSales / nonCancelled.length).toFixed(2)) : 0,
      },
      series:
        granularity === "day"
          ? [
              { label: "11:00", orders: 1, revenue: 420 },
              { label: "13:00", orders: 2, revenue: Math.round(netSales * 0.65) },
              { label: "19:00", orders: nonCancelled.length, revenue: Math.round(netSales) },
            ]
          : granularity === "month"
            ? [
                { label: "Week 1", orders: 12, revenue: 5400 },
                { label: "Week 2", orders: 15, revenue: 6820 },
                { label: "Week 3", orders: 18, revenue: 7940 },
                { label: "This Week", orders: nonCancelled.length, revenue: Math.round(netSales) },
              ]
            : [
                { label: "Oct", orders: 95, revenue: 42100 },
                { label: "Nov", orders: 112, revenue: 51400 },
                { label: "Dec", orders: nonCancelled.length, revenue: Math.round(netSales) },
              ],
      sources: ["online", "admin_pos", "manual_counter"].map((src) => {
        const subset = nonCancelled.filter((o) => o.order_source === src);
        return { source: src, orders: subset.length, revenue: subset.reduce((s, o) => s + o.total_amount, 0) };
      }),
      types: ["delivery", "takeaway", "dine_in"].map((tp) => {
        const subset = nonCancelled.filter((o) => o.order_type === tp);
        return { type: tp, orders: subset.length, revenue: subset.reduce((s, o) => s + o.total_amount, 0) };
      }),
      payments: ["razorpay", "upi", "cash", "cod", "card"]
        .map((m) => {
          const subset = nonCancelled.filter((o) => o.payment_method === m);
          return { method: m, count: subset.length, amount: subset.reduce((s, o) => s + o.amount_paid, 0) };
        })
        .filter((x) => x.count > 0),
      categories: this.categories
        .map((cat) => {
          let unitsSold = 0;
          let rev = 0;
          for (const o of nonCancelled) {
            for (const it of o.order_items ?? []) {
              if (it.category_name === cat.name) {
                unitsSold += it.quantity;
                rev += it.item_total;
              }
            }
          }
          return { category: cat.name, units_sold: unitsSold, revenue: rev };
        })
        .filter((c) => c.units_sold > 0),
      top_items: sortedItems.slice(0, 10),
      least_items: this.foods
        .map((f) => {
          const stat = itemStats.get(f.id);
          return {
            food_item_id: f.id,
            food_name: f.name,
            quantity_sold: stat?.quantity_sold ?? 0,
            revenue: stat?.revenue ?? 0,
            last_sold_at: stat ? nowIso() : null,
          };
        })
        .sort((a, b) => a.quantity_sold - b.quantity_sold)
        .slice(0, 10),
    };
  }

  getFoodSales(): FoodSalesRow[] {
    return this.foods.map((f) => {
      let ordered = 0;
      let sold = 0;
      let cancelled = 0;
      let rev = 0;
      let orderCount = 0;
      let lastSold: string | null = null;
      for (const o of this.orders) {
        const match = (o.order_items ?? []).filter((it) => it.food_item_id === f.id);
        if (!match.length) continue;
        const qty = match.reduce((s, m) => s + m.quantity, 0);
        ordered += qty;
        if (o.order_status === "cancelled") {
          cancelled += qty;
        } else {
          sold += qty;
          rev += match.reduce((s, m) => s + m.item_total, 0);
          orderCount++;
          lastSold = o.created_at;
        }
      }
      return {
        food_item_id: f.id,
        food_name: f.name,
        category_name: f.food_categories?.name ?? "Menu",
        dietary_type: f.dietary_type,
        availability_status: f.availability_status,
        quantity_ordered: ordered,
        quantity_sold: sold,
        quantity_cancelled: cancelled,
        revenue: rev,
        order_count: orderCount,
        avg_selling_price: f.current_price,
        last_sold_at: lastSold,
      };
    });
  }

  getStaffDirectory(): StaffMemberRecord[] {
    const merged = new Map<string, StaffMemberRecord>();
    for (const member of this.staffMembers) {
      merged.set(member.key, { ...member, roles: [...member.roles] });
    }
    for (const agent of this.agents) {
      const key = agent.user_id ?? `agent:${agent.id}`;
      const existing = merged.get(key);
      if (existing) {
        if (!existing.roles.includes("delivery_agent")) {
          existing.roles.push("delivery_agent");
        }
        existing.agent_id = agent.id;
        existing.is_active = existing.is_active && agent.is_active;
      } else {
        merged.set(key, {
          key,
          staff_id: null,
          user_id: agent.user_id,
          agent_id: agent.id,
          employee_code: null,
          full_name: agent.full_name,
          email: agent.email,
          mobile: agent.mobile,
          designation: "Delivery Agent",
          shift_name: "Delivery",
          roles: ["delivery_agent"],
          is_active: agent.is_active,
          created_at: nowIso(),
        });
      }
    }
    return Array.from(merged.values());
  }

  registerProvisionedCredentials(params: {
    user_id: string;
    full_name: string;
    email: string;
    mobile: string;
    password?: string;
    role: AppRole;
  }) {
    const email = params.email.trim().toLowerCase();
    if (!email || !params.password) return;
    const accounts = this.loadRegisteredAccounts();
    const idx = accounts.findIndex(
      (a) => a.profile.email.trim().toLowerCase() === email || a.profile.id === params.user_id,
    );
    const now = nowIso();
    if (idx >= 0) {
      const existing = accounts[idx];
      accounts[idx] = {
        profile: {
          ...existing.profile,
          full_name: params.full_name.trim() || existing.profile.full_name,
          mobile: params.mobile.trim() || existing.profile.mobile,
          is_active: true,
          updated_at: now,
        },
        password: params.password,
        roles: existing.roles.includes(params.role)
          ? existing.roles
          : [...existing.roles, params.role],
      };
    } else {
      accounts.push({
        profile: {
          id: params.user_id,
          full_name: params.full_name.trim(),
          mobile: params.mobile.trim() || null,
          email,
          avatar_url: null,
          loyalty_points: 0,
          is_active: true,
          created_at: now,
          updated_at: now,
        },
        password: params.password,
        roles: [params.role],
      });
    }
    this.saveRegisteredAccounts(accounts);
  }

  addStaffMember(params: {
    user_id: string;
    full_name: string;
    email: string;
    mobile: string;
    password?: string;
    role: AppRole;
    designation?: string;
    shift_name?: string;
  }): StaffMemberRecord {
    const email = params.email.trim().toLowerCase();
    this.registerProvisionedCredentials({
      user_id: params.user_id,
      full_name: params.full_name,
      email,
      mobile: params.mobile,
      password: params.password,
      role: params.role,
    });
    const existing = this.staffMembers.find(
      (s) => s.email.trim().toLowerCase() === email || s.user_id === params.user_id,
    );
    if (existing) {
      if (!existing.roles.includes(params.role)) {
        existing.roles.push(params.role);
      }
      existing.full_name = params.full_name.trim() || existing.full_name;
      existing.mobile = params.mobile.trim() || existing.mobile;
      existing.designation = params.designation?.trim() || STAFF_ROLE_LABELS[params.role];
      existing.shift_name = params.shift_name?.trim() || existing.shift_name;
      existing.is_active = true;
      return { ...existing };
    }
    const created: StaffMemberRecord = {
      key: params.user_id,
      staff_id: `stf-${Date.now()}`,
      user_id: params.user_id,
      agent_id: null,
      employee_code: `EMP-${String(this.staffMembers.length + 1).padStart(3, "0")}`,
      full_name: params.full_name.trim(),
      email,
      mobile: params.mobile.trim() || null,
      designation: params.designation?.trim() || STAFF_ROLE_LABELS[params.role],
      shift_name: params.shift_name?.trim() || "General",
      roles: [params.role],
      is_active: true,
      created_at: nowIso(),
    };
    this.staffMembers = [created, ...this.staffMembers];
    return { ...created };
  }

  markStaffActiveByEmail(emailInput: string): boolean {
    const email = emailInput.trim().toLowerCase();
    if (!email) return false;
    let activated = false;

    this.staffMembers = this.staffMembers.map((m) => {
      if (m.email.trim().toLowerCase() !== email) return m;
      if (!m.is_active) activated = true;
      return { ...m, is_active: true };
    });

    this.agents = this.agents.map((a) => {
      if (a.email.trim().toLowerCase() !== email) return a;
      if (!a.is_active) activated = true;
      return { ...a, is_active: true };
    });

    const accounts = this.loadRegisteredAccounts();
    let accountsChanged = false;
    for (const acc of accounts) {
      if (acc.profile.email.trim().toLowerCase() === email && !acc.profile.is_active) {
        acc.profile.is_active = true;
        accountsChanged = true;
        activated = true;
      }
    }
    if (accountsChanged) {
      this.saveRegisteredAccounts(accounts);
    }

    return activated;
  }

  setStaffActive(key: string, isActive: boolean) {
    let matchedEmail: string | null = null;
    this.staffMembers = this.staffMembers.map((m) => {
      if (m.key === key || m.user_id === key) {
        matchedEmail = m.email.trim().toLowerCase();
        return { ...m, is_active: isActive };
      }
      return m;
    });
    this.agents = this.agents.map((a) => {
      if (a.user_id === key || `agent:${a.id}` === key || a.id === key) {
        matchedEmail = a.email.trim().toLowerCase();
        return { ...a, is_active: isActive, is_available: isActive ? a.is_available : false };
      }
      return a;
    });
    if (matchedEmail) {
      const accounts = this.loadRegisteredAccounts();
      let changed = false;
      for (const acc of accounts) {
        if (acc.profile.email.trim().toLowerCase() === matchedEmail) {
          acc.profile.is_active = isActive;
          changed = true;
        }
      }
      if (changed) this.saveRegisteredAccounts(accounts);
    }
  }
}

export const demoStore = new DemoStore();
