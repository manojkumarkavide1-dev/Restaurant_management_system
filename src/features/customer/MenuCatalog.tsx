import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Clock, Flame, Heart, Plus, Search, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { demoStore } from "@/services/demoStore";
import { fetchCategories, fetchMenuItems } from "@/services/api";
import { useAuth } from "@/context/AuthContext";
import { useBranding } from "@/context/BrandingContext";
import { useCart } from "@/context/CartContext";
import { isSupabaseConfigured, supabase } from "@/services/supabase";
import { formatCurrency } from "@/utils/formatters";
import type { CartCustomization, DietaryType, FoodCustomization, FoodItem } from "@/types/domain";
import { AvailabilityBadge, VegIndicator } from "@/components/shared/StatusIndicators";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Label, Textarea } from "@/components/ui/input";

type QuickFilter = "all" | DietaryType | "popular" | "available";

export function MenuCatalog({
  initialFilter = "all",
  limitItems,
  showHeader = true,
}: {
  initialFilter?: QuickFilter;
  limitItems?: number;
  showHeader?: boolean;
}) {
  const { settings } = useBranding();
  const { user } = useAuth();
  const { addItem } = useCart();

  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [dietaryFilter, setDietaryFilter] = useState<QuickFilter>(initialFilter);
  const [search, setSearch] = useState("");
  const [customizingFood, setCustomizingFood] = useState<FoodItem | null>(null);

  const { data: categories = [] } = useQuery({
    queryKey: ["food_categories", "active"],
    queryFn: () => fetchCategories(false),
  });

  const { data: items = [], isLoading, isError, error } = useQuery({
    queryKey: ["food_items", "public"],
    queryFn: () => fetchMenuItems(false),
  });

  const { data: favoriteIds = [], refetch: refetchFavs } = useQuery({
    queryKey: ["favorite_foods", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      if (!isSupabaseConfigured) return [...demoStore.favorites];
      const { data } = await supabase
        .from("favorite_foods")
        .select("food_item_id")
        .eq("user_id", user!.id);
      return (data ?? []).map((r) => r.food_item_id as string);
    },
  });

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = items.filter((item) => {
      if (selectedCategory !== "all" && item.category_id !== selectedCategory) return false;
      if (dietaryFilter === "veg" && item.dietary_type !== "veg") return false;
      if (dietaryFilter === "non_veg" && item.dietary_type !== "non_veg") return false;
      if (dietaryFilter === "egg" && item.dietary_type !== "egg") return false;
      if (dietaryFilter === "popular" && !item.is_popular) return false;
      if (dietaryFilter === "available" && item.availability_status !== "available") return false;
      if (q) {
        const hay = `${item.name} ${item.description} ${item.food_categories?.name ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return limitItems ? list.slice(0, limitItems) : list;
  }, [items, selectedCategory, dietaryFilter, search, limitItems]);

  const toggleFavorite = async (foodId: string) => {
    if (!user) {
      toast.info("Please sign in to save favourite dishes");
      return;
    }
    if (!isSupabaseConfigured) {
      if (demoStore.favorites.includes(foodId)) {
        demoStore.favorites = demoStore.favorites.filter((id) => id !== foodId);
        toast.success("Removed from favourites");
      } else {
        demoStore.favorites.push(foodId);
        toast.success("Added to favourites");
      }
      refetchFavs();
      return;
    }
    if (favoriteIds.includes(foodId)) {
      await supabase
        .from("favorite_foods")
        .delete()
        .eq("user_id", user.id)
        .eq("food_item_id", foodId);
      toast.success("Removed from favourites");
    } else {
      await supabase
        .from("favorite_foods")
        .insert({ user_id: user.id, food_item_id: foodId });
      toast.success("Added to favourites");
    }
    refetchFavs();
  };

  const handleAddClick = (item: FoodItem) => {
    if (item.availability_status !== "available") {
      toast.error(`${item.name} is currently unavailable`);
      return;
    }
    const activeCustoms = (item.food_customizations ?? []).filter((c) => c.is_available);
    if (item.is_customizable || activeCustoms.length > 0) {
      setCustomizingFood(item);
      return;
    }
    addItem(item, 1, []);
    toast.success(`Added ${item.name} to cart`);
  };

  const filterChips: Array<{ id: QuickFilter; label: string }> = [
    { id: "all", label: "All" },
    { id: "veg", label: "Veg" },
    { id: "non_veg", label: "Non-Veg" },
    { id: "egg", label: "Egg" },
    { id: "popular", label: "Popular" },
    { id: "available", label: "Available Now" },
  ];

  return (
    <section className="space-y-6">
      {showHeader && (
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-2xl font-bold tracking-tight">Explore Our Menu</h2>
            <p className="text-sm text-muted-foreground">
              Filter by Veg, Non-Veg, Egg, category, or search your favourite dish.
            </p>
          </div>
          <div className="relative w-full md:w-80">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search biryani, paneer, noodles..."
              className="pl-9"
            />
          </div>
        </div>
      )}

      {/* Dietary & Quick Filter Bar */}
      <div className="flex flex-wrap items-center gap-2">
        {filterChips.map((chip) => {
          const active = dietaryFilter === chip.id;
          return (
            <button
              key={chip.id}
              onClick={() => setDietaryFilter(chip.id)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all ${
                active
                  ? "border-primary bg-primary text-primary-foreground shadow-sm"
                  : "bg-card text-foreground hover:bg-muted"
              }`}
            >
              {(chip.id === "veg" || chip.id === "non_veg" || chip.id === "egg") && (
                <VegIndicator type={chip.id} />
              )}
              {chip.id === "popular" && <Flame className="h-3.5 w-3.5" />}
              {chip.label}
            </button>
          );
        })}
      </div>

      {/* Category Pills */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        <button
          onClick={() => setSelectedCategory("all")}
          className={`shrink-0 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
            selectedCategory === "all"
              ? "bg-foreground text-background"
              : "bg-card border text-muted-foreground hover:text-foreground"
          }`}
        >
          All Categories
        </button>
        {categories.map((cat) => (
          <button
            key={cat.id}
            onClick={() => setSelectedCategory(cat.id)}
            className={`shrink-0 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              selectedCategory === cat.id
                ? "bg-foreground text-background"
                : "bg-card border text-muted-foreground hover:text-foreground"
            }`}
          >
            {cat.name}
          </button>
        ))}
      </div>

      {/* Food Grid */}
      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-72 animate-pulse rounded-xl border bg-muted" />
          ))}
        </div>
      ) : isError ? (
        <Card className="border-destructive/40 bg-destructive/5">
          <CardContent className="space-y-2 py-8 text-center text-sm">
            <div className="font-semibold text-destructive">
              Could not load menu from Supabase
            </div>
            <p className="text-xs text-muted-foreground">
              {(error as Error)?.message || "Connection or authentication error"}
            </p>
            <p className="text-xs text-muted-foreground">
              Check that <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> (from Supabase Project Settings → API) are valid in <code>.env</code> and that SQL migrations + <code>seed.sql</code> have been executed.
            </p>
          </CardContent>
        </Card>
      ) : filteredItems.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            {isSupabaseConfigured
              ? "No dishes match the selected filters."
              : "Connect your Supabase project in .env and run supabase/seed.sql to load menu items."}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredItems.map((item) => {
            const isAvailable = item.availability_status === "available";
            const isFav = favoriteIds.includes(item.id);
            return (
              <Card
                key={item.id}
                className={`group flex flex-col overflow-hidden transition-shadow hover:shadow-md ${
                  !isAvailable ? "opacity-75" : ""
                }`}
              >
                <div className="relative aspect-[16/10] w-full overflow-hidden bg-muted">
                  {item.image_url ? (
                    <img
                      src={item.image_url}
                      alt={item.name}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      loading="lazy"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                      No Image
                    </div>
                  )}

                  <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5">
                    <VegIndicator type={item.dietary_type} />
                    {item.offer_label && (
                      <Badge className="bg-amber-500 text-white">{item.offer_label}</Badge>
                    )}
                    {item.is_todays_special && (
                      <Badge variant="default" className="gap-1">
                        <Sparkles className="h-3 w-3" /> Special
                      </Badge>
                    )}
                  </div>

                  <button
                    onClick={() => toggleFavorite(item.id)}
                    aria-label="Toggle Favourite"
                    className="absolute right-2.5 top-2.5 rounded-full bg-white/90 p-1.5 text-rose-500 shadow-sm hover:scale-105"
                  >
                    <Heart className={`h-4 w-4 ${isFav ? "fill-rose-500" : ""}`} />
                  </button>
                </div>

                <CardContent className="flex flex-1 flex-col justify-between p-4">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-semibold leading-snug">{item.name}</h3>
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                      {item.description}
                    </p>
                    <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                      {(item.food_categories?.name ??
                        categories.find((c) => c.id === item.category_id)?.name) && (
                        <span className="rounded bg-secondary px-2 py-0.5 font-medium text-secondary-foreground">
                          {item.food_categories?.name ??
                            categories.find((c) => c.id === item.category_id)?.name}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" /> {item.prep_time_minutes}m
                      </span>
                      {!isAvailable && <AvailabilityBadge status={item.availability_status} />}
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t pt-3">
                    <div>
                      <span className="text-base font-bold">
                        {formatCurrency(
                          item.current_price,
                          settings.currency_symbol,
                          settings.currency_code,
                        )}
                      </span>
                      {item.original_price && item.original_price > item.current_price && (
                        <span className="ml-1.5 text-xs text-muted-foreground line-through">
                          {formatCurrency(
                            item.original_price,
                            settings.currency_symbol,
                            settings.currency_code,
                          )}
                        </span>
                      )}
                    </div>

                    <Button
                      size="sm"
                      disabled={!isAvailable}
                      onClick={() => handleAddClick(item)}
                      className="gap-1"
                    >
                      <Plus className="h-4 w-4" />
                      {isAvailable ? "Add" : "Unavailable"}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {customizingFood && (
        <CustomizationDialog
          food={customizingFood}
          onClose={() => setCustomizingFood(null)}
          onConfirm={(qty, selected, notes) => {
            addItem(customizingFood, qty, selected, notes);
            toast.success(`Added ${customizingFood.name} to cart`);
            setCustomizingFood(null);
          }}
        />
      )}
    </section>
  );
}

export function CustomizationDialog({
  food,
  onClose,
  onConfirm,
}: {
  food: FoodItem;
  onClose: () => void;
  onConfirm: (qty: number, customizations: CartCustomization[], notes: string) => void;
}) {
  const { settings } = useBranding();
  const [qty, setQty] = useState(1);
  const [notes, setNotes] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    const groups = new Map<string, FoodCustomization[]>();
    for (const c of food.food_customizations ?? []) {
      if (!c.is_available) continue;
      groups.set(c.group_name, [...(groups.get(c.group_name) ?? []), c]);
    }
    const defaults: string[] = [];
    groups.forEach((opts) => {
      if (opts[0]?.is_required) defaults.push(opts[0].id);
    });
    return defaults;
  });

  const grouped = useMemo(() => {
    const map = new Map<string, FoodCustomization[]>();
    for (const opt of food.food_customizations ?? []) {
      if (!opt.is_available) continue;
      map.set(opt.group_name, [...(map.get(opt.group_name) ?? []), opt]);
    }
    return Array.from(map.entries());
  }, [food]);

  const toggleOption = (opt: FoodCustomization, allInGroup: FoodCustomization[]) => {
    if (opt.selection_type === "single") {
      const otherIds = new Set(allInGroup.map((o) => o.id));
      setSelectedIds((prev) => [...prev.filter((id) => !otherIds.has(id)), opt.id]);
    } else {
      setSelectedIds((prev) =>
        prev.includes(opt.id) ? prev.filter((id) => id !== opt.id) : [...prev, opt.id],
      );
    }
  };

  const selectedOptions: CartCustomization[] = (food.food_customizations ?? [])
    .filter((o) => selectedIds.includes(o.id))
    .map((o) => ({
      id: o.id,
      group_name: o.group_name,
      option_name: o.option_name,
      additional_price: Number(o.additional_price),
    }));

  const unitTotal =
    Number(food.current_price) +
    selectedOptions.reduce((sum, o) => sum + o.additional_price, 0);

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <VegIndicator type={food.dietary_type} />
            {food.name}
          </DialogTitle>
          <DialogDescription>{food.description}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {grouped.map(([groupName, opts]) => (
            <div key={groupName} className="space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <span>{groupName}</span>
                {opts[0]?.is_required && <span className="text-primary">Required</span>}
              </div>
              <div className="space-y-1.5">
                {opts.map((opt) => {
                  const checked = selectedIds.includes(opt.id);
                  return (
                    <button
                      type="button"
                      key={opt.id}
                      onClick={() => toggleOption(opt, opts)}
                      className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-sm transition-colors ${
                        checked ? "border-primary bg-accent" : "hover:bg-muted"
                      }`}
                    >
                      <span>{opt.option_name}</span>
                      <span className="text-xs font-medium">
                        {opt.additional_price > 0
                          ? `+${formatCurrency(opt.additional_price, settings.currency_symbol, settings.currency_code)}`
                          : "Included"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          <div className="space-y-1.5">
            <Label htmlFor="dish-notes">Special Cooking Instructions (optional)</Label>
            <Textarea
              id="dish-notes"
              placeholder="Less oil, extra crispy, no onion..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <div className="flex items-center justify-between border-t pt-3">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setQty((q) => Math.max(1, q - 1))}
              >
                -
              </Button>
              <span className="w-8 text-center font-semibold">{qty}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setQty((q) => q + 1)}
              >
                +
              </Button>
            </div>
            <Button onClick={() => onConfirm(qty, selectedOptions, notes)}>
              Add • {formatCurrency(unitTotal * qty, settings.currency_symbol, settings.currency_code)}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
