# Complete Restaurant Food Ordering, POS & Management System

A full-stack, role-based **Restaurant Food Ordering, Point of Sale (POS), Kitchen Display (KDS), Delivery Partner Portal, Inventory, and Daily/Monthly/Yearly Analytics** platform built with **React, Vite, TypeScript, Tailwind CSS, Shadcn/UI, Recharts, Leaflet, jsPDF, and Supabase**.

---

## 1. Key Interfaces & User Roles

| Interface | Route(s) | Allowed Roles |
|---|---|---|
| **Customer Website & Dashboard** | `/`, `/menu`, `/menu/table/:token`, `/checkout`, `/orders`, `/orders/:id`, `/dashboard` | Public + `customer` (and staff) |
| **Admin Dashboard (16 Modules)** | `/admin/*` | `super_admin`, `admin`, `cashier` (scoped) |
| **Restaurant POS System** | `/admin/pos` | `super_admin`, `admin`, `cashier` |
| **Kitchen Display System (KDS)** | `/kitchen` | `super_admin`, `admin`, `kitchen_staff` |
| **Delivery Agent Portal** | `/agent` | `super_admin`, `admin`, `delivery_agent` |

Roles supported in `public.user_roles`:
- `customer`
- `super_admin` (can manage staff accounts, roles, permissions, and all settings)
- `admin`
- `cashier`
- `kitchen_staff`
- `delivery_agent`

---

## 2. Features Highlights

- **Dynamic Restaurant Branding**: Name, logo, banner, tagline, address, contact info, opening hours, holidays, open/closed status, delivery fee, tax %, currency, and theme colors stored in `restaurant_settings` and synced live via Supabase Realtime.
- **Menu & Daily Price Management**: 9 starter categories + custom categories, `Veg` / `Non-Veg` / `Egg` dietary filters, customizations/add-ons, availability statuses (`available`, `out_of_stock`, `temporarily_unavailable`, `scheduled`), bulk % price adjustments, scheduled price changes, and `food_price_history`.
- **Restaurant POS (`/admin/pos`)**: Create Dine-In (with table & guest count), Manual Takeaway, or Phone Delivery orders for registered or unregistered walk-in guests; supports split/partial Cash, UPI, Card, and Pending payments; sends tickets to KDS; prints 80mm thermal receipts & downloads PDF invoices.
- **Kitchen Display System (`/kitchen`)**: Real-time incoming tickets across Online & POS orders with audio alerts and one-click status transitions (`new` → `accepted` → `preparing` → `ready` → `completed`).
- **Delivery Management & Live Map**: Fleet management, assignment, COD cash collection, and opt-in GPS location tracking rendered on an OpenStreetMap Leaflet map.
- **Razorpay Secure Payments**: Edge Functions for order creation (`create-razorpay-order`), HMAC signature verification (`verify-razorpay-payment`), webhook processing (`razorpay-webhook`), and refunds (`initiate-razorpay-refund`).
- **Inventory & Recipe Deduction**: Ingredient tracking, dish recipes (`food_ingredients`), wastage logs, low-stock alerts, and idempotent automatic stock deduction + auto out-of-stock flagging.
- **Day / Month / Year Business & Sold-Out Analytics (`/admin/analytics`)**: Reconciled `Asia/Kolkata` reporting excluding cancelled orders from completed sales, food-wise quantities ordered/sold/cancelled, Top 10 / Least 10 dishes, **Food Availability & Sold-Out Analysis** (manual vs inventory stockout), PDF reports, and CSV exports.

---

## 3. Setup & Configuration

### Step 1: Install Dependencies
```bash
npm install
```

### Step 2: Configure Environment Variables
Copy `.env.example` to `.env`:
```env
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
VITE_RAZORPAY_KEY_ID=rzp_test_your_key_id
VITE_MAP_TILE_URL=https://tile.openstreetmap.org/{z}/{x}/{y}.png
VITE_APP_TIMEZONE=Asia/Kolkata
```

### Step 3: Initialize Supabase Database
Run the SQL migrations in order in the Supabase SQL Editor (or via `supabase db push`):
1. `supabase/migrations/0001_enums_and_core_identity.sql`
2. `supabase/migrations/0002_menu_pricing_cart_addresses.sql`
3. `supabase/migrations/0003_orders_payments_kitchen_delivery.sql`
4. `supabase/migrations/0004_inventory_and_analytics_summaries.sql`
5. `supabase/migrations/0005_rls_and_storage_policies.sql`
6. `supabase/migrations/0006_transactional_rpcs_and_analytics.sql`
7. `supabase/seed.sql`

### Step 4: Bootstrap First Super Admin User
1. Sign up normally via `/register` (or Supabase Auth Dashboard).
2. Promote that user to `super_admin` in the Supabase SQL Editor:
```sql
insert into public.user_roles (user_id, role)
select id, 'super_admin'::public.app_role
from public.profiles
where email = 'your-admin-email@example.com'
on conflict (user_id, role) do nothing;
```
Once logged in as `super_admin`, use **Admin → Staff Management** (`/admin/staff`) to create `admin`, `cashier`, `kitchen_staff`, and `delivery_agent` accounts.

### Step 5: Deploy Supabase Edge Functions & Secrets
```bash
supabase functions deploy create-razorpay-order
supabase functions deploy verify-razorpay-payment
supabase functions deploy razorpay-webhook
supabase functions deploy initiate-razorpay-refund
supabase functions deploy manage-staff
supabase functions deploy apply-scheduled-prices

supabase secrets set RAZORPAY_KEY_ID=rzp_test_xxx RAZORPAY_KEY_SECRET=xxx RAZORPAY_WEBHOOK_SECRET=xxx
```

---

## 4. Verification Commands

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

---

## 5. Deployment

1. Build the frontend: `npm run build` (outputs to `dist/`).
2. Deploy `dist/` to Vercel, Netlify, or Cloudflare Pages with SPA fallback routing (`/* -> /index.html`).
3. Configure your Razorpay Webhook URL to `https://<project-ref>.supabase.co/functions/v1/razorpay-webhook` for events `payment.captured`, `payment.failed`, and `refund.processed`.
