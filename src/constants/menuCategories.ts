export interface StandardCategoryDef {
  id: string;
  name: string;
  slug: string;
  description: string;
  sort_order: number;
}

export const STANDARD_CATEGORIES: StandardCategoryDef[] = [
  { id: "cat-1", name: "Starters", slug: "starters", description: "Crispy appetizers, tikkas, and tandoori bites", sort_order: 1 },
  { id: "cat-2", name: "Main Course", slug: "main-course", description: "Rich signature curries and chef specials", sort_order: 2 },
  { id: "cat-3", name: "Biryani", slug: "biryani", description: "Slow-cooked dum biryanis with aromatic saffron rice", sort_order: 3 },
  { id: "cat-4", name: "Rice Items", slug: "rice-items", description: "Jeera rice, pulao, and steamed specialties", sort_order: 4 },
  { id: "cat-5", name: "Chinese", slug: "chinese", description: "Wok-tossed noodles, fried rice, and Manchurian", sort_order: 5 },
  { id: "cat-6", name: "Indian Cuisine", slug: "indian-cuisine", description: "Traditional breads, thalis, and homestyle classics", sort_order: 6 },
  { id: "cat-7", name: "Desserts", slug: "desserts", description: "Traditional Indian sweets and decadent treats", sort_order: 7 },
  { id: "cat-8", name: "Beverages", slug: "beverages", description: "Refreshing lassi, coolers, masala chai, and shakes", sort_order: 8 },
  { id: "cat-9", name: "Snacks", slug: "snacks", description: "Evening chaats, samosas, and quick bites", sort_order: 9 },
  { id: "cat-10", name: "General", slug: "general", description: "Default menu category", sort_order: 100 },
];

export const STANDARD_CATEGORY_PREFIX = "standard:";
