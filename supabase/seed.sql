-- ============================================================================
-- seed.sql
-- Initial Restaurant Settings, Categories (9 required), Veg/Non-Veg/Egg Menu,
-- Customizations, Tables, Coupons, and Starter Inventory
-- ============================================================================

insert into public.restaurants (slug, is_primary)
values ('primary-restaurant', true)
on conflict (slug) do nothing;

insert into public.restaurant_settings (
  id,
  restaurant_id,
  name,
  tagline,
  description,
  contact_number,
  email,
  address,
  opening_time,
  closing_time,
  is_open,
  delivery_charge,
  free_delivery_above,
  min_order_value,
  prep_time_minutes,
  currency_code,
  currency_symbol,
  tax_rate_percent,
  timezone,
  theme_primary_color,
  theme_accent_color
)
select
  1,
  r.id,
  'Spice & Ember Kitchen',
  'Handcrafted Indian, Biryani & Wok Classics — Fresh to Your Table or Door.',
  'Modern family restaurant serving authentic starters, biryanis, curries, Indo-Chinese specialties, desserts, and artisanal beverages.',
  '+91 98765 43210',
  'orders@spiceandember.in',
  '42 Residency Road, Ashok Nagar, Bengaluru 560025',
  '09:00',
  '23:00',
  true,
  40.00,
  499.00,
  100.00,
  25,
  'INR',
  '₹',
  5.00,
  'Asia/Kolkata',
  '#D95D24',
  '#B91C1C'
from public.restaurants r
where r.slug = 'primary-restaurant'
on conflict (id) do nothing;

-- ----------------------------------------------------------------------------
-- Restaurant Tables (for Dine-in & QR Code Menu)
-- ----------------------------------------------------------------------------
insert into public.restaurant_tables (table_number, label, capacity, status)
values
  ('T1', 'Window Booth 1', 2, 'available'),
  ('T2', 'Window Booth 2', 2, 'available'),
  ('T3', 'Family Table 3', 4, 'available'),
  ('T4', 'Family Table 4', 4, 'available'),
  ('T5', 'Center Table 5', 6, 'available'),
  ('T6', 'Patio Table 6', 4, 'available'),
  ('T7', 'Lounge Table 7', 8, 'available')
on conflict (table_number) do nothing;

-- ----------------------------------------------------------------------------
-- Food Categories (All 9 Required Categories)
-- ----------------------------------------------------------------------------
insert into public.food_categories (name, slug, description, sort_order, is_active)
values
  ('Starters', 'starters', 'Crispy appetizers, tikkas, and tandoori bites', 1, true),
  ('Main Course', 'main-course', 'Rich signature curries and chef specials', 2, true),
  ('Biryani', 'biryani', 'Slow-cooked dum biryanis with aromatic saffron rice', 3, true),
  ('Rice Items', 'rice-items', 'Jeera rice, pulao, and steamed specialties', 4, true),
  ('Chinese', 'chinese', 'Wok-tossed noodles, fried rice, and Manchurian', 5, true),
  ('Indian Cuisine', 'indian-cuisine', 'Traditional breads, thalis, and homestyle classics', 6, true),
  ('Desserts', 'desserts', 'Traditional Indian sweets and decadent treats', 7, true),
  ('Beverages', 'beverages', 'Refreshing lassi, coolers, masala chai, and shakes', 8, true),
  ('Snacks', 'snacks', 'Evening chaats, samosas, and quick bites', 9, true)
on conflict (slug) do nothing;

-- ----------------------------------------------------------------------------
-- Sample Menu Items (Veg, Non-Veg & Egg across categories)
-- ----------------------------------------------------------------------------
with cats as (
  select id, slug from public.food_categories
)
insert into public.food_items (
  category_id, name, slug, description, image_url, dietary_type,
  current_price, original_price, prep_time_minutes, availability_status,
  is_popular, is_todays_special, is_customizable, offer_label, spice_level, sort_order
)
values
  (
    (select id from cats where slug = 'starters'),
    'Paneer Tikka Charcoal',
    'paneer-tikka-charcoal',
    'Cottage cheese marinated in spiced hung curd, char-grilled with bell peppers and onions.',
    'https://images.unsplash.com/photo-1567188040759-fb8a883dc6d8?auto=format&fit=crop&w=800&q=80',
    'veg', 260.00, 290.00, 18, 'available', true, true, true, '10% OFF', 'medium', 1
  ),
  (
    (select id from cats where slug = 'starters'),
    'Crispy Chicken 65',
    'crispy-chicken-65',
    'South Indian style spiced fried chicken tossed with curry leaves and green chilies.',
    'https://images.unsplash.com/photo-1610057099443-fde8c4d50f91?auto=format&fit=crop&w=800&q=80',
    'non_veg', 295.00, null, 18, 'available', true, false, true, null, 'hot', 2
  ),
  (
    (select id from cats where slug = 'main-course'),
    'Butter Chicken Masala',
    'butter-chicken-masala',
    'Tender tandoori chicken simmered in velvety tomato-cashew makhani gravy.',
    'https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=800&q=80',
    'non_veg', 360.00, 395.00, 22, 'available', true, true, true, 'Chef Special', 'mild', 3
  ),
  (
    (select id from cats where slug = 'main-course'),
    'Kadai Paneer',
    'kadai-paneer',
    'Fresh paneer cubes tossed with roasted coriander seeds, capsicum, and rich tomato masala.',
    'https://images.unsplash.com/photo-1631452180519-c014fe946bc7?auto=format&fit=crop&w=800&q=80',
    'veg', 285.00, null, 20, 'available', true, false, true, null, 'medium', 4
  ),
  (
    (select id from cats where slug = 'biryani'),
    'Hyderabadi Chicken Dum Biryani',
    'hyderabadi-chicken-dum-biryani',
    'Long-grain basmati rice layered with saffron, mint, fried onions, and succulent chicken.',
    'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=800&q=80',
    'non_veg', 340.00, 380.00, 25, 'available', true, true, true, 'Bestseller', 'medium', 5
  ),
  (
    (select id from cats where slug = 'biryani'),
    'Subz Dum Biryani',
    'subz-dum-biryani',
    'Garden vegetables and paneer slow-cooked on dum with aromatic whole spices and raita.',
    'https://images.unsplash.com/photo-1642821373181-696a54913e93?auto=format&fit=crop&w=800&q=80',
    'veg', 270.00, null, 22, 'available', false, false, true, null, 'medium', 6
  ),
  (
    (select id from cats where slug = 'biryani'),
    'Masala Egg Biryani',
    'masala-egg-biryani',
    'Spiced boiled eggs seared in masala and layered with fragrant saffron basmati rice.',
    'https://images.unsplash.com/photo-1589302168068-964664d93dc0?auto=format&fit=crop&w=800&q=80',
    'egg', 265.00, null, 20, 'available', true, false, true, null, 'medium', 7
  ),
  (
    (select id from cats where slug = 'rice-items'),
    'Ghee Jeera Basmati Rice',
    'ghee-jeera-basmati-rice',
    'Fluffy aged basmati tempered with toasted cumin seeds and pure cow ghee.',
    'https://images.unsplash.com/photo-1596797038530-2c107229654b?auto=format&fit=crop&w=800&q=80',
    'veg', 160.00, null, 12, 'available', false, false, false, null, 'mild', 8
  ),
  (
    (select id from cats where slug = 'chinese'),
    'Schezwan Hakka Noodles',
    'schezwan-hakka-noodles',
    'High-flame wok-tossed noodles with crisp seasonal vegetables and house Schezwan chili oil.',
    'https://images.unsplash.com/photo-1585032226651-759b368d7246?auto=format&fit=crop&w=800&q=80',
    'veg', 210.00, null, 15, 'available', true, false, true, null, 'hot', 9
  ),
  (
    (select id from cats where slug = 'chinese'),
    'Egg & Chicken Fried Rice',
    'egg-chicken-fried-rice',
    'Classic street-style fried rice wok-tossed with scrambled egg, tender chicken, and spring onions.',
    'https://images.unsplash.com/photo-1603133872878-684f208fb84b?auto=format&fit=crop&w=800&q=80',
    'non_veg', 250.00, null, 15, 'available', false, false, true, null, 'medium', 10
  ),
  (
    (select id from cats where slug = 'indian-cuisine'),
    'Garlic Butter Naan & Dal Tadka Combo',
    'garlic-naan-dal-tadka',
    'Two crisp tandoori garlic naans paired with smoky yellow lentil dal tadka.',
    'https://images.unsplash.com/photo-1626777552726-4a6b54c97e46?auto=format&fit=crop&w=800&q=80',
    'veg', 220.00, 250.00, 18, 'available', true, true, false, 'Combo Deal', 'mild', 11
  ),
  (
    (select id from cats where slug = 'desserts'),
    'Warm Gulab Jamun (2 Pcs)',
    'warm-gulab-jamun',
    'Soft khoya dumplings soaked in cardamom and rose-water saffron syrup.',
    'https://images.unsplash.com/photo-1666190092159-3171cf0fbb12?auto=format&fit=crop&w=800&q=80',
    'veg', 110.00, null, 8, 'available', true, false, false, null, 'mild', 12
  ),
  (
    (select id from cats where slug = 'beverages'),
    'Punjabi Mango Lassi',
    'punjabi-mango-lassi',
    'Chilled thick yogurt blended with Alphonso mango pulp and crushed pistachios.',
    'https://images.unsplash.com/photo-1527661591475-527312dd65f5?auto=format&fit=crop&w=800&q=80',
    'veg', 130.00, null, 5, 'available', true, false, false, null, 'mild', 13
  ),
  (
    (select id from cats where slug = 'snacks'),
    'Crispy Punjabi Samosa (2 Pcs)',
    'crispy-punjabi-samosa',
    'Flaky golden pastry stuffed with spiced potatoes and green peas, served with tamarind & mint chutneys.',
    'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=800&q=80',
    'veg', 90.00, null, 10, 'available', false, false, false, null, 'medium', 14
  )
on conflict (slug) do nothing;

-- Sample Customizations on customizable items
insert into public.food_customizations (food_item_id, group_name, option_name, selection_type, is_required, additional_price, sort_order)
select fi.id, 'Spice Level', opt.label, 'single', true, 0, opt.ord
from public.food_items fi
cross join (values ('Mild', 1), ('Medium', 2), ('Extra Spicy', 3)) as opt(label, ord)
where fi.is_customizable = true
on conflict do nothing;

insert into public.food_customizations (food_item_id, group_name, option_name, selection_type, is_required, additional_price, sort_order)
select fi.id, 'Add-Ons', opt.label, 'multiple', false, opt.price, opt.ord
from public.food_items fi
cross join (values ('Extra Cheese', 45.00, 1), ('Extra Portion', 90.00, 2), ('Mint Raita Dip', 30.00, 3)) as opt(label, price, ord)
where fi.is_customizable = true
on conflict do nothing;

-- Sample Active Coupon
insert into public.coupons (
  code, title, description, discount_type, discount_value, max_discount, min_order_value, scope, is_active
)
values
  ('WELCOME20', '20% Off Your Order', 'Get 20% off up to ₹150 on orders above ₹299', 'percentage', 20.00, 150.00, 299.00, 'all', true),
  ('FLAT50', 'Flat ₹50 Off', 'Instant ₹50 savings on orders above ₹249', 'fixed', 50.00, 50.00, 249.00, 'all', true)
on conflict (code) do nothing;

-- Starter Inventory Items
insert into public.inventory_items (name, sku, unit, current_stock, reorder_level, cost_per_unit, supplier_name)
values
  ('Basmati Rice Aged', 'ING-RICE-01', 'kg', 45.000, 10.000, 110.00, 'Deccan Grains Co.'),
  ('Fresh Paneer Block', 'ING-PAN-01', 'kg', 18.000, 5.000, 320.00, 'Nandini Dairy Supply'),
  ('Chicken Boneless', 'ING-CHK-01', 'kg', 25.000, 6.000, 280.00, 'FreshFarm Poultry'),
  ('Farm Eggs', 'ING-EGG-01', 'pcs', 180.000, 30.000, 7.50, 'FreshFarm Poultry'),
  ('Cooking Butter & Cream', 'ING-BTR-01', 'kg', 12.000, 3.000, 480.00, 'Nandini Dairy Supply')
on conflict (name) do nothing;
