-- ============================================================================
-- 0016_ensure_standard_categories.sql
-- Ensure all 10 standard menu categories exist and are active in food_categories
-- so admin item creation and storefront category filtering always stay aligned.
-- ============================================================================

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
  ('Snacks', 'snacks', 'Evening chaats, samosas, and quick bites', 9, true),
  ('General', 'general', 'Default menu category', 100, true)
on conflict (slug) do update
  set is_active = true;
