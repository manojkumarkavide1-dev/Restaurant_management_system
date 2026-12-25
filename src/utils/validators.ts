import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().email("Enter a valid email address"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

export const registerSchema = z.object({
  full_name: z.string().min(2, "Full name is required"),
  mobile: z.string().min(10, "Enter a valid mobile number"),
  email: z.string().email("Enter a valid email address"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

export const addressSchema = z.object({
  label: z.string().min(1, "Label is required"),
  recipient_name: z.string().min(2, "Recipient name is required"),
  mobile: z.string().min(10, "Valid mobile number is required"),
  address_line: z.string().min(5, "Street address is required"),
  landmark: z.string().optional(),
  city: z.string().min(2, "City is required"),
  pin_code: z.string().min(4, "PIN / Postal code is required"),
});

export const foodItemSchema = z.object({
  category_id: z.string().uuid("Select a category").optional(),
  name: z.string().min(2, "Dish name is required"),
  description: z.string().min(4, "Description is required"),
  dietary_type: z.enum(["veg", "non_veg", "egg"]),
  current_price: z.coerce.number().min(0, "Price cannot be negative"),
  original_price: z.coerce.number().min(0).nullable().optional(),
  prep_time_minutes: z.coerce.number().int().min(1).max(240),
  available_quantity: z.coerce.number().int().min(0).nullable().optional(),
  track_inventory: z.boolean().default(false),
  availability_status: z.enum([
    "available",
    "out_of_stock",
    "temporarily_unavailable",
    "scheduled",
  ]),
  is_popular: z.boolean().default(false),
  is_todays_special: z.boolean().default(false),
  is_customizable: z.boolean().default(false),
  offer_label: z.string().optional(),
  spice_level: z.enum(["mild", "medium", "hot"]).default("medium"),
});

export const couponSchema = z.object({
  code: z.string().min(3, "Code must be at least 3 chars").transform((s) => s.toUpperCase().trim()),
  title: z.string().min(2, "Title required"),
  description: z.string().optional(),
  discount_type: z.enum(["percentage", "fixed"]),
  discount_value: z.coerce.number().positive("Discount must be positive"),
  max_discount: z.coerce.number().min(0).nullable().optional(),
  min_order_value: z.coerce.number().min(0).default(0),
  scope: z.enum(["all", "first_order", "category", "food_item"]).default("all"),
  usage_limit: z.coerce.number().int().positive().nullable().optional(),
  per_customer_limit: z.coerce.number().int().positive().default(1),
  expires_at: z.string().optional(),
  is_active: z.boolean().default(true),
});
