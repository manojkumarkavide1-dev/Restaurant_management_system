import React, { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Edit2, History, Plus, Sliders, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { useBranding } from "@/context/BrandingContext";
import { demoStore } from "@/services/demoStore";
import { fetchCategories, fetchMenuItems, uploadPublicAsset } from "@/services/api";
import { isSupabaseConfigured, supabase } from "@/services/supabase";
import { formatCurrency, formatDateTime } from "@/utils/formatters";
import type { AvailabilityStatus, DietaryType, FoodItem } from "@/types/domain";
import { AvailabilityBadge, VegIndicator } from "@/components/shared/StatusIndicators";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Select, Switch, Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/controls";

const DEFAULT_CATEGORIES = [
  { name: "Starters", slug: "starters", description: "Crispy appetizers, tikkas, and tandoori bites", sort_order: 1 },
  { name: "Main Course", slug: "main-course", description: "Rich signature curries and chef specials", sort_order: 2 },
  { name: "Biryani", slug: "biryani", description: "Slow-cooked dum biryanis with aromatic saffron rice", sort_order: 3 },
  { name: "Rice Items", slug: "rice-items", description: "Jeera rice, pulao, and steamed specialties", sort_order: 4 },
  { name: "Chinese", slug: "chinese", description: "Wok-tossed noodles, fried rice, and Manchurian", sort_order: 5 },
  { name: "Indian Cuisine", slug: "indian-cuisine", description: "Traditional breads, thalis, and homestyle classics", sort_order: 6 },
  { name: "Desserts", slug: "desserts", description: "Traditional Indian sweets and decadent treats", sort_order: 7 },
  { name: "Beverages", slug: "beverages", description: "Refreshing lassi, coolers, masala chai, and shakes", sort_order: 8 },
  { name: "Snacks", slug: "snacks", description: "Evening chaats, samosas, and quick bites", sort_order: 9 },
];

export function MenuManagementPage() {
  const { settings } = useBranding();
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [editingItem, setEditingItem] = useState<Partial<FoodItem> | null>(null);
  const [imageUploading, setImageUploading] = useState(false);
  const [newCatName, setNewCatName] = useState("");
  const [newCatDesc, setNewCatDesc] = useState("");
  const [quickCatName, setQuickCatName] = useState("");
  const [seedingCats, setSeedingCats] = useState(false);
  const [customItem, setCustomItem] = useState<FoodItem | null>(null);
  const [custGroup, setCustGroup] = useState("Add-Ons");
  const [custOption, setCustOption] = useState("");
  const [custPrice, setCustPrice] = useState(0);
  const [custType, setCustType] = useState<"single" | "multiple">("multiple");

  // Pricing state
  const [bulkPercent, setBulkPercent] = useState(5);
  const [bulkCategory, setBulkCategory] = useState("all");
  const [schedFoodId, setSchedFoodId] = useState("");
  const [schedPrice, setSchedPrice] = useState(0);
  const [schedEffective, setSchedEffective] = useState("");

  const {
    data: categories = [],
    error: categoriesError,
    isLoading: categoriesLoading,
  } = useQuery({
    queryKey: ["food_categories", "all"],
    queryFn: () => fetchCategories(true),
  });

  useEffect(() => {
    if (editingItem && !editingItem.category_id && categories.length > 0) {
      setEditingItem((prev) => (prev ? { ...prev, category_id: categories[0].id } : prev));
    }
  }, [categories, editingItem]);

  const { data: items = [] } = useQuery({
    queryKey: ["food_items", "admin"],
    queryFn: () => fetchMenuItems(false),
  });

  const { data: priceHistory = [] } = useQuery({
    queryKey: ["food_price_history"],
    queryFn: async () => {
      if (!isSupabaseConfigured) return [];
      const { data } = await supabase
        .from("food_price_history")
        .select("*, food_items(name), profiles(full_name)")
        .order("created_at", { ascending: false })
        .limit(50);
      return data ?? [];
    },
  });

  const refreshMenu = () => {
    queryClient.invalidateQueries({ queryKey: ["food_items"] });
    queryClient.invalidateQueries({ queryKey: ["food_categories"] });
    queryClient.invalidateQueries({ queryKey: ["food_price_history"] });
  };

  const handleSeedDefaultCategories = async () => {
    if (!isSupabaseConfigured) return;
    setSeedingCats(true);
    try {
      const { data, error } = await supabase
        .from("food_categories")
        .upsert(
          DEFAULT_CATEGORIES.map((c) => ({ ...c, is_active: true })),
          { onConflict: "slug" },
        )
        .select("*");
      if (error) throw error;
      await queryClient.invalidateQueries({ queryKey: ["food_categories"] });
      if (editingItem && !editingItem.category_id && data?.[0]?.id) {
        setEditingItem((prev) => (prev ? { ...prev, category_id: data[0].id } : prev));
      }
      toast.success(`Added ${data?.length ?? DEFAULT_CATEGORIES.length} standard food categories`);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSeedingCats(false);
    }
  };

  const handleQuickCreateCategory = async (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    if (!isSupabaseConfigured) {
      toast.info("Use the Categories tab in Preview Mode");
      return;
    }
    const slug = `${trimmed.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now().toString().slice(-4)}`;
    const { data, error } = await supabase
      .from("food_categories")
      .insert({
        name: trimmed,
        slug,
        sort_order: categories.length + 1,
        is_active: true,
      })
      .select("*")
      .single();
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`Category "${trimmed}" created`);
    setQuickCatName("");
    await queryClient.invalidateQueries({ queryKey: ["food_categories"] });
    if (editingItem && data?.id) {
      setEditingItem((prev) => (prev ? { ...prev, category_id: data.id } : prev));
    }
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    const slug = `${newCatName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now().toString().slice(-4)}`;
    const { error } = await supabase.from("food_categories").insert({
      name: newCatName.trim(),
      slug,
      description: newCatDesc.trim() || null,
      sort_order: categories.length + 1,
    });
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Category created");
    setNewCatName("");
    setNewCatDesc("");
    refreshMenu();
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem?.name || !editingItem?.category_id) {
      toast.error("Name and category are required");
      return;
    }
    const payload = {
      category_id: editingItem.category_id,
      name: editingItem.name,
      slug:
        editingItem.slug ||
        `${editingItem.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now().toString().slice(-4)}`,
      description: editingItem.description || "",
      image_url: editingItem.image_url || null,
      dietary_type: (editingItem.dietary_type || "veg") as DietaryType,
      current_price: Number(editingItem.current_price ?? 0),
      original_price: editingItem.original_price ? Number(editingItem.original_price) : null,
      prep_time_minutes: Number(editingItem.prep_time_minutes ?? 15),
      available_quantity: editingItem.available_quantity ?? null,
      track_inventory: Boolean(editingItem.track_inventory),
      availability_status: (editingItem.availability_status || "available") as AvailabilityStatus,
      is_popular: Boolean(editingItem.is_popular),
      is_todays_special: Boolean(editingItem.is_todays_special),
      is_customizable: Boolean(editingItem.is_customizable),
      offer_label: editingItem.offer_label || null,
      spice_level: editingItem.spice_level || "medium",
    };

    const res = editingItem.id
      ? await supabase.from("food_items").update(payload).eq("id", editingItem.id)
      : await supabase.from("food_items").insert(payload);

    if (res.error) {
      toast.error(res.error.message);
      return;
    }
    toast.success(editingItem.id ? "Dish updated" : "Dish added");
    setEditingItem(null);
    refreshMenu();
  };

  const handleAvailabilityChange = async (item: FoodItem, status: AvailabilityStatus) => {
    if (!isSupabaseConfigured) {
      demoStore.setFoodAvailability(item.id, status);
      toast.success(`${item.name} marked ${status.replace(/_/g, " ")}`);
      refreshMenu();
      return;
    }
    const { error } = await supabase.rpc("set_food_availability", {
      p_food_item_id: item.id,
      p_new_status: status,
      p_reason_type: "manual",
      p_notes: `Changed via Menu Management`,
      p_actor_id: user?.id ?? null,
    });
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`${item.name} marked ${status.replace(/_/g, " ")}`);
    refreshMenu();
  };

  const handleArchiveItem = async (item: FoodItem) => {
    if (!window.confirm(`Archive "${item.name}"? Historical order snapshots will be preserved.`)) {
      return;
    }
    const { error } = await supabase
      .from("food_items")
      .update({ is_archived: true })
      .eq("id", item.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Dish archived");
    refreshMenu();
  };

  const handleBulkPriceAdjust = async () => {
    const targets = items.filter((i) => bulkCategory === "all" || i.category_id === bulkCategory);
    if (!targets.length) return;
    if (!window.confirm(`Adjust prices by ${bulkPercent}% for ${targets.length} item(s)?`)) return;

    for (const item of targets) {
      const next = Math.max(0, Number((item.current_price * (1 + bulkPercent / 100)).toFixed(2)));
      await supabase.from("food_items").update({ current_price: next }).eq("id", item.id);
    }
    toast.success(`Updated prices for ${targets.length} items`);
    refreshMenu();
  };

  const handleSchedulePrice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schedFoodId || !schedEffective) return;
    const food = items.find((i) => i.id === schedFoodId);
    if (!food) return;

    const { error } = await supabase.from("food_price_history").insert({
      food_item_id: schedFoodId,
      previous_price: food.current_price,
      new_price: Number(schedPrice),
      effective_from: new Date(schedEffective).toISOString(),
      status: "scheduled",
      reason: "Scheduled price change",
      updated_by: user?.id ?? null,
    });
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Price change scheduled");
    setSchedFoodId("");
    refreshMenu();
  };

  const handleAddCustomization = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customItem || !custOption.trim()) return;
    const { error } = await supabase.from("food_customizations").insert({
      food_item_id: customItem.id,
      group_name: custGroup,
      option_name: custOption.trim(),
      selection_type: custType,
      additional_price: Number(custPrice || 0),
    });
    if (error) {
      toast.error(error.message);
      return;
    }
    await supabase.from("food_items").update({ is_customizable: true }).eq("id", customItem.id);
    toast.success("Customization option added");
    setCustOption("");
    setCustPrice(0);
    refreshMenu();
  };

  const sym = settings.currency_symbol;
  const code = settings.currency_code;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Menu Management System</h1>
          <p className="text-xs text-muted-foreground">
            Manage dishes, categories, Veg/Non-Veg/Egg types, customizations, daily pricing, and availability.
          </p>
        </div>
        <Button
          onClick={() =>
            setEditingItem({
              category_id: categories[0]?.id ?? "",
              dietary_type: "veg",
              availability_status: "available",
              prep_time_minutes: 15,
              current_price: 150,
              spice_level: "medium",
            })
          }
        >
          <Plus className="mr-1.5 h-4 w-4" /> Add Food Item
        </Button>
      </div>

      {categoriesError && (
        <Card className="border-destructive/40 bg-destructive/5">
          <CardContent className="p-4 text-xs text-destructive">
            Failed to load food categories: {(categoriesError as Error).message}. Check Supabase RLS policies (`0005_rls_and_storage_policies.sql`).
          </CardContent>
        </Card>
      )}

      {!categoriesLoading && !categoriesError && categories.length === 0 && (
        <Card className="border-amber-300 bg-amber-50">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 text-xs text-amber-950">
            <span>
              No food categories exist in your Supabase database yet (`food_categories` is empty). Seed the 9 standard categories or create one under the Categories tab before adding dishes.
            </span>
            <Button size="sm" disabled={seedingCats} onClick={handleSeedDefaultCategories}>
              {seedingCats ? "Adding Categories..." : "Add 9 Default Categories"}
            </Button>
          </CardContent>
        </Card>
      )}

      <Tabs defaultValue="items">
        <TabsList>
          <TabsTrigger value="items">Food Items ({items.length})</TabsTrigger>
          <TabsTrigger value="categories">Categories ({categories.length})</TabsTrigger>
          <TabsTrigger value="pricing">Daily Price Management</TabsTrigger>
        </TabsList>

        <TabsContent value="items" className="space-y-3">
          {items.map((item) => (
            <Card key={item.id}>
              <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3">
                  <img
                    src={item.image_url || ""}
                    alt={item.name}
                    className="h-14 w-14 rounded-lg object-cover bg-muted shrink-0"
                  />
                  <div>
                    <div className="flex flex-wrap items-center gap-2 font-semibold">
                      <VegIndicator type={item.dietary_type} />
                      <span>{item.name}</span>
                      <AvailabilityBadge status={item.availability_status} />
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {item.food_categories?.name} •{" "}
                      <strong>{formatCurrency(item.current_price, sym, code)}</strong> • Prep{" "}
                      {item.prep_time_minutes}m
                      {item.track_inventory && item.available_quantity !== null
                        ? ` • Stock: ${item.available_quantity}`
                        : ""}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Select
                    className="h-8 w-44 text-xs"
                    value={item.availability_status}
                    onChange={(e) =>
                      handleAvailabilityChange(item, e.target.value as AvailabilityStatus)
                    }
                  >
                    <option value="available">Available</option>
                    <option value="out_of_stock">Out of Stock</option>
                    <option value="temporarily_unavailable">Temp. Unavailable</option>
                    <option value="scheduled">Scheduled</option>
                  </Select>
                  <Button size="sm" variant="outline" onClick={() => setCustomItem(item)}>
                    <Sliders className="mr-1 h-3.5 w-3.5" /> Add-ons
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setEditingItem(item)}>
                    <Edit2 className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive"
                    onClick={() => handleArchiveItem(item)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </TabsContent>

        <TabsContent value="categories" className="grid gap-6 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Add Custom Category</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveCategory} className="space-y-3">
                <div>
                  <Label>Category Name</Label>
                  <Input
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    placeholder="e.g., Tandoor Combos"
                  />
                </div>
                <div>
                  <Label>Description</Label>
                  <Input
                    value={newCatDesc}
                    onChange={(e) => setNewCatDesc(e.target.value)}
                    placeholder="Short category tagline"
                  />
                </div>
                <Button type="submit">Create Category</Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Active Categories</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {categories.map((cat) => (
                <div key={cat.id} className="flex items-center justify-between rounded-lg border p-2.5 text-sm">
                  <div>
                    <div className="font-semibold">{cat.name}</div>
                    <div className="text-xs text-muted-foreground">{cat.description}</div>
                  </div>
                  <Switch
                    checked={cat.is_active}
                    onCheckedChange={async (checked) => {
                      await supabase
                        .from("food_categories")
                        .update({ is_active: checked })
                        .eq("id", cat.id);
                      refreshMenu();
                    }}
                  />
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="pricing" className="space-y-6">
          <div className="grid gap-6 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Bulk Percentage Price Update</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div>
                  <Label>Category Scope</Label>
                  <Select value={bulkCategory} onChange={(e) => setBulkCategory(e.target.value)}>
                    <option value="all">All Categories</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label>Percentage Adjustment (% e.g. 10 or -5)</Label>
                  <Input
                    type="number"
                    value={bulkPercent}
                    onChange={(e) => setBulkPercent(Number(e.target.value))}
                  />
                </div>
                <Button onClick={handleBulkPriceAdjust}>Apply Bulk Price Change</Button>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Schedule Future Price Change</CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSchedulePrice} className="space-y-3">
                  <div>
                    <Label>Food Item</Label>
                    <Select value={schedFoodId} onChange={(e) => setSchedFoodId(e.target.value)}>
                      <option value="">Select dish...</option>
                      {items.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.name} ({formatCurrency(i.current_price, sym, code)})
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <Label>New Price</Label>
                      <Input
                        type="number"
                        value={schedPrice}
                        onChange={(e) => setSchedPrice(Number(e.target.value))}
                      />
                    </div>
                    <div>
                      <Label>Effective Date &amp; Time</Label>
                      <Input
                        type="datetime-local"
                        value={schedEffective}
                        onChange={(e) => setSchedEffective(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button type="submit">Schedule Change</Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={async () => {
                        const { data } = await supabase.rpc("apply_scheduled_food_prices");
                        toast.success(`Applied ${data ?? 0} due scheduled price(s)`);
                        refreshMenu();
                      }}
                    >
                      Apply Due Prices Now
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <History className="h-4 w-4" /> Price Change Audit History
              </CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="py-2">Dish</th>
                    <th className="py-2">Previous</th>
                    <th className="py-2">New</th>
                    <th className="py-2">Effective</th>
                    <th className="py-2">Status</th>
                    <th className="py-2">Updated By</th>
                  </tr>
                </thead>
                <tbody>
                  {priceHistory.map((row: Record<string, unknown>) => (
                    <tr key={String(row.id)} className="border-b last:border-none">
                      <td className="py-2 font-medium">
                        {(row.food_items as { name?: string } | null)?.name ?? "—"}
                      </td>
                      <td className="py-2">{formatCurrency(Number(row.previous_price), sym, code)}</td>
                      <td className="py-2 font-semibold">{formatCurrency(Number(row.new_price), sym, code)}</td>
                      <td className="py-2">{formatDateTime(String(row.effective_from), settings.timezone)}</td>
                      <td className="py-2 capitalize">{String(row.status)}</td>
                      <td className="py-2">
                        {(row.profiles as { full_name?: string } | null)?.full_name ?? "Admin"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Add / Edit Food Modal */}
      {editingItem && (
        <Dialog open onOpenChange={() => setEditingItem(null)}>
          <DialogContent className="max-w-xl">
            <DialogHeader>
              <DialogTitle>{editingItem.id ? "Edit Food Item" : "Add Food Item"}</DialogTitle>
            </DialogHeader>
            <form onSubmit={handleSaveItem} className="space-y-3 text-sm">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label>Food Name</Label>
                  <Input
                    required
                    value={editingItem.name ?? ""}
                    onChange={(e) => setEditingItem({ ...editingItem, name: e.target.value })}
                  />
                </div>
                <div>
                  <Label>Category</Label>
                  <Select
                    value={editingItem.category_id ?? ""}
                    onChange={(e) =>
                      setEditingItem({ ...editingItem, category_id: e.target.value })
                    }
                  >
                    <option value="" disabled>
                      {categoriesLoading
                        ? "Loading categories..."
                        : categories.length === 0
                          ? "No categories yet — create one below"
                          : "Select category..."}
                    </option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </Select>
                  {categories.length === 0 && !categoriesLoading && (
                    <div className="mt-2 space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-950">
                      <div>No categories found in database yet.</div>
                      <div className="flex flex-wrap gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          className="h-7 px-2.5 text-xs"
                          disabled={seedingCats}
                          onClick={handleSeedDefaultCategories}
                        >
                          {seedingCats ? "Adding..." : "Load 9 Default Categories"}
                        </Button>
                      </div>
                      <div className="flex gap-1.5">
                        <Input
                          className="h-7 bg-white text-xs"
                          placeholder="Or type category (e.g. Biryani)"
                          value={quickCatName}
                          onChange={(e) => setQuickCatName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              void handleQuickCreateCategory(quickCatName);
                            }
                          }}
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 px-2.5 text-xs"
                          onClick={() => handleQuickCreateCategory(quickCatName)}
                        >
                          Add
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div>
                <Label>Description</Label>
                <Textarea
                  value={editingItem.description ?? ""}
                  onChange={(e) =>
                    setEditingItem({ ...editingItem, description: e.target.value })
                  }
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <Label>Dietary Type</Label>
                  <Select
                    value={editingItem.dietary_type ?? "veg"}
                    onChange={(e) =>
                      setEditingItem({
                        ...editingItem,
                        dietary_type: e.target.value as DietaryType,
                      })
                    }
                  >
                    <option value="veg">Veg</option>
                    <option value="non_veg">Non-Veg</option>
                    <option value="egg">Egg</option>
                  </Select>
                </div>
                <div>
                  <Label>Current Price ({sym})</Label>
                  <Input
                    type="number"
                    step="0.01"
                    required
                    value={editingItem.current_price ?? 0}
                    onChange={(e) =>
                      setEditingItem({
                        ...editingItem,
                        current_price: Number(e.target.value),
                      })
                    }
                  />
                </div>
                <div>
                  <Label>Original Price ({sym})</Label>
                  <Input
                    type="number"
                    step="0.01"
                    value={editingItem.original_price ?? ""}
                    onChange={(e) =>
                      setEditingItem({
                        ...editingItem,
                        original_price: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <Label>Prep Time (mins)</Label>
                  <Input
                    type="number"
                    value={editingItem.prep_time_minutes ?? 15}
                    onChange={(e) =>
                      setEditingItem({
                        ...editingItem,
                        prep_time_minutes: Number(e.target.value),
                      })
                    }
                  />
                </div>
                <div>
                  <Label>Offer Label</Label>
                  <Input
                    placeholder="20% OFF"
                    value={editingItem.offer_label ?? ""}
                    onChange={(e) =>
                      setEditingItem({ ...editingItem, offer_label: e.target.value })
                    }
                  />
                </div>
                <div>
                  <Label>Available Stock Qty</Label>
                  <Input
                    type="number"
                    placeholder="Optional"
                    value={editingItem.available_quantity ?? ""}
                    onChange={(e) =>
                      setEditingItem({
                        ...editingItem,
                        available_quantity: e.target.value ? Number(e.target.value) : null,
                        track_inventory: Boolean(e.target.value),
                      })
                    }
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>Food Image URL or Upload</Label>
                <div className="flex gap-2">
                  <Input
                    placeholder="https://..."
                    value={editingItem.image_url ?? ""}
                    onChange={(e) =>
                      setEditingItem({ ...editingItem, image_url: e.target.value })
                    }
                  />
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-medium hover:bg-muted">
                    <Upload className="h-3.5 w-3.5" />
                    {imageUploading ? "Uploading..." : "Upload"}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        setImageUploading(true);
                        try {
                          const url = await uploadPublicAsset("menu-images", f, "dishes");
                          setEditingItem({ ...editingItem, image_url: url });
                          toast.success("Image uploaded");
                        } catch (err) {
                          toast.error((err as Error).message);
                        } finally {
                          setImageUploading(false);
                        }
                      }}
                    />
                  </label>
                </div>
              </div>

              <div className="flex flex-wrap gap-5 pt-2">
                <label className="flex items-center gap-2 text-xs">
                  <Switch
                    checked={Boolean(editingItem.is_popular)}
                    onCheckedChange={(v) => setEditingItem({ ...editingItem, is_popular: v })}
                  />
                  Popular Item
                </label>
                <label className="flex items-center gap-2 text-xs">
                  <Switch
                    checked={Boolean(editingItem.is_todays_special)}
                    onCheckedChange={(v) =>
                      setEditingItem({ ...editingItem, is_todays_special: v })
                    }
                  />
                  Today&apos;s Special
                </label>
                <label className="flex items-center gap-2 text-xs">
                  <Switch
                    checked={Boolean(editingItem.is_customizable)}
                    onCheckedChange={(v) =>
                      setEditingItem({ ...editingItem, is_customizable: v })
                    }
                  />
                  Customizable
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <Button type="button" variant="outline" onClick={() => setEditingItem(null)}>
                  Cancel
                </Button>
                <Button type="submit">Save Dish</Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      )}

      {/* Customizations Modal */}
      {customItem && (
        <Dialog open onOpenChange={() => setCustomItem(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Customizations for {customItem.name}</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              {(customItem.food_customizations ?? []).map((c) => (
                <div key={c.id} className="flex items-center justify-between rounded-lg border p-2.5 text-xs">
                  <div>
                    <strong>{c.group_name}:</strong> {c.option_name} (+
                    {formatCurrency(c.additional_price, sym, code)})
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive"
                    onClick={async () => {
                      await supabase.from("food_customizations").delete().eq("id", c.id);
                      refreshMenu();
                      setCustomItem(null);
                    }}
                  >
                    Remove
                  </Button>
                </div>
              ))}

              <form onSubmit={handleAddCustomization} className="space-y-2 border-t pt-3">
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    placeholder="Group (e.g. Spice Level / Add-Ons)"
                    value={custGroup}
                    onChange={(e) => setCustGroup(e.target.value)}
                  />
                  <Select
                    value={custType}
                    onChange={(e) => setCustType(e.target.value as "single" | "multiple")}
                  >
                    <option value="single">Single Select</option>
                    <option value="multiple">Multiple Select</option>
                  </Select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    placeholder="Option Name (e.g. Extra Cheese)"
                    value={custOption}
                    onChange={(e) => setCustOption(e.target.value)}
                  />
                  <Input
                    type="number"
                    placeholder="Extra Charge"
                    value={custPrice}
                    onChange={(e) => setCustPrice(Number(e.target.value))}
                  />
                </div>
                <Button type="submit" size="sm">Add Option</Button>
              </form>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
