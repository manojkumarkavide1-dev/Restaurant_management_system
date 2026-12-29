import React, { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Edit2, History, Plus, Sliders, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { STANDARD_CATEGORIES, STANDARD_CATEGORY_PREFIX } from "@/constants/menuCategories";
import { useAuth } from "@/context/AuthContext";
import { useBranding } from "@/context/BrandingContext";
import { demoStore } from "@/services/demoStore";
import { fetchCategories, fetchMenuItems, uploadPublicAsset } from "@/services/api";
import { isSupabaseConfigured, supabase } from "@/services/supabase";
import { formatCurrency, formatDateTime } from "@/utils/formatters";
import type { AvailabilityStatus, DietaryType, FoodCategory, FoodItem } from "@/types/domain";
import { AvailabilityBadge, VegIndicator } from "@/components/shared/StatusIndicators";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Select, Switch, Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/controls";

export function MenuManagementPage() {
  const { settings } = useBranding();
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [editingItem, setEditingItem] = useState<Partial<FoodItem> | null>(null);
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>("all");
  const [imageUploading, setImageUploading] = useState(false);
  const [newCatName, setNewCatName] = useState("");
  const [newCatDesc, setNewCatDesc] = useState("");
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

  const { data: categories = [] } = useQuery({
    queryKey: ["food_categories", "all"],
    queryFn: () => fetchCategories(true),
  });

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

  const { categoryOptions, missingStandardCategories } = useMemo(() => {
    const matchedIds = new Set<string>();
    const options: Array<{
      value: string;
      label: string;
      slug: string;
      category: FoodCategory | null;
    }> = [];
    const missing: typeof STANDARD_CATEGORIES = [];

    for (const def of STANDARD_CATEGORIES) {
      const existing = categories.find(
        (c) =>
          c.slug.toLowerCase() === def.slug ||
          c.name.trim().toLowerCase() === def.name.toLowerCase(),
      );
      if (existing) {
        matchedIds.add(existing.id);
        options.push({
          value: existing.id,
          label: existing.name,
          slug: existing.slug,
          category: existing,
        });
      } else {
        missing.push(def);
        options.push({
          value: `${STANDARD_CATEGORY_PREFIX}${def.slug}`,
          label: def.name,
          slug: def.slug,
          category: null,
        });
      }
    }

    for (const cat of categories) {
      if (!matchedIds.has(cat.id)) {
        options.push({
          value: cat.id,
          label: cat.name,
          slug: cat.slug,
          category: cat,
        });
      }
    }

    return { categoryOptions: options, missingStandardCategories: missing };
  }, [categories]);

  const filteredItems = useMemo(() => {
    if (selectedCategoryFilter === "all") return items;
    const selectedOpt = categoryOptions.find(
      (opt) => opt.value === selectedCategoryFilter || opt.slug === selectedCategoryFilter,
    );
    return items.filter(
      (item) =>
        item.category_id === selectedCategoryFilter ||
        (selectedOpt?.category && item.category_id === selectedOpt.category.id) ||
        (selectedOpt && item.food_categories?.slug === selectedOpt.slug),
    );
  }, [items, selectedCategoryFilter, categoryOptions]);

  const countForOption = (opt: (typeof categoryOptions)[number]) =>
    items.filter(
      (item) =>
        item.category_id === opt.value ||
        (opt.category && item.category_id === opt.category.id) ||
        item.food_categories?.slug === opt.slug,
    ).length;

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
          STANDARD_CATEGORIES.map((c) => ({
            name: c.name,
            slug: c.slug,
            description: c.description,
            sort_order: c.sort_order,
            is_active: true,
          })),
          { onConflict: "slug" },
        )
        .select("*");
      if (error) throw error;
      await queryClient.invalidateQueries({ queryKey: ["food_categories"] });
      toast.success(`Synced ${data?.length ?? STANDARD_CATEGORIES.length} standard food categories`);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSeedingCats(false);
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
    const trimmedName = editingItem?.name?.trim();
    if (!trimmedName) {
      toast.error("Food name is required");
      return;
    }

    const selectedCatVal = editingItem?.category_id?.trim() ?? "";
    if (!selectedCatVal) {
      toast.error("Please select a category");
      return;
    }

    if (!isSupabaseConfigured) {
      const demoCatId = selectedCatVal.startsWith(STANDARD_CATEGORY_PREFIX)
        ? selectedCatVal.slice(STANDARD_CATEGORY_PREFIX.length)
        : selectedCatVal;
      demoStore.saveFoodItem({
        ...editingItem,
        name: trimmedName,
        category_id: demoCatId,
      });
      toast.success(editingItem?.id ? "Dish updated" : "Dish added");
      setEditingItem(null);
      refreshMenu();
      return;
    }

    let resolvedCategoryId = selectedCatVal;
    if (selectedCatVal.startsWith(STANDARD_CATEGORY_PREFIX)) {
      const slug = selectedCatVal.slice(STANDARD_CATEGORY_PREFIX.length);
      const stdDef = STANDARD_CATEGORIES.find((c) => c.slug === slug);
      const { data: catData, error: catErr } = await supabase
        .from("food_categories")
        .upsert(
          {
            name: stdDef?.name ?? "General",
            slug: stdDef?.slug ?? "general",
            description: stdDef?.description ?? "Default menu category",
            sort_order: stdDef?.sort_order ?? 100,
            is_active: true,
          },
          { onConflict: "slug" },
        )
        .select("id")
        .single();
      if (catErr || !catData?.id) {
        const msg = catErr?.message || "Failed to assign selected category";
        toast.error(
          msg.toLowerCase().includes("permission denied")
            ? `${msg} — Run supabase/migrations/0008_schema_grants_and_rls_fix.sql in Supabase SQL Editor.`
            : msg,
        );
        return;
      }
      resolvedCategoryId = catData.id;
    } else {
      const existingCat = categories.find((c) => c.id === resolvedCategoryId);
      if (existingCat && !existingCat.is_active) {
        await supabase
          .from("food_categories")
          .update({ is_active: true })
          .eq("id", resolvedCategoryId);
      }
    }

    if (!resolvedCategoryId) {
      toast.error("Unable to resolve menu category");
      return;
    }

    const payload = {
      category_id: resolvedCategoryId,
      name: trimmedName,
      slug:
        editingItem?.slug ||
        `${trimmedName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now().toString().slice(-4)}`,
      description: editingItem?.description || "",
      image_url: editingItem?.image_url || null,
      dietary_type: (editingItem?.dietary_type || "veg") as DietaryType,
      current_price: Number(editingItem?.current_price ?? 0),
      original_price: editingItem?.original_price ? Number(editingItem.original_price) : null,
      prep_time_minutes: Number(editingItem?.prep_time_minutes ?? 15),
      available_quantity: editingItem?.available_quantity ?? null,
      track_inventory: Boolean(editingItem?.track_inventory),
      availability_status: (editingItem?.availability_status || "available") as AvailabilityStatus,
      is_popular: Boolean(editingItem?.is_popular),
      is_todays_special: Boolean(editingItem?.is_todays_special),
      is_customizable: Boolean(editingItem?.is_customizable),
      offer_label: editingItem?.offer_label || null,
      spice_level: editingItem?.spice_level || "medium",
    };

    const res = editingItem?.id
      ? await supabase.from("food_items").update(payload).eq("id", editingItem.id)
      : await supabase.from("food_items").insert(payload);

    if (res.error) {
      toast.error(res.error.message);
      return;
    }
    toast.success(editingItem?.id ? "Dish updated" : "Dish added");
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
    if (!isSupabaseConfigured) {
      demoStore.archiveFoodItem(item.id);
      toast.success("Dish archived");
      refreshMenu();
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
              category_id:
                selectedCategoryFilter !== "all" ? selectedCategoryFilter : "",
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

      <Tabs defaultValue="items">
        <TabsList>
          <TabsTrigger value="items">Food Items ({items.length})</TabsTrigger>
          <TabsTrigger value="categories">Categories ({categories.length})</TabsTrigger>
          <TabsTrigger value="pricing">Daily Price Management</TabsTrigger>
        </TabsList>

        <TabsContent value="items" className="space-y-4">
          <div className="flex gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedCategoryFilter("all")}
              className={`shrink-0 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                selectedCategoryFilter === "all"
                  ? "bg-foreground text-background"
                  : "border bg-card text-muted-foreground hover:text-foreground"
              }`}
            >
              All Categories ({items.length})
            </button>
            {categoryOptions.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setSelectedCategoryFilter(opt.value)}
                className={`shrink-0 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                  selectedCategoryFilter === opt.value
                    ? "bg-foreground text-background"
                    : "border bg-card text-muted-foreground hover:text-foreground"
                }`}
              >
                {opt.label} ({countForOption(opt)})
              </button>
            ))}
          </div>

          {filteredItems.length === 0 ? (
            <Card>
              <CardContent className="py-10 text-center text-sm text-muted-foreground">
                No food items in this category yet. Click &ldquo;Add Food Item&rdquo; to add one.
              </CardContent>
            </Card>
          ) : (
            <>
              <Card className="hidden md:block">
                <CardContent className="overflow-x-auto p-0">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b bg-muted/40 text-left text-xs font-semibold text-muted-foreground">
                        <th className="px-4 py-3">Food Item</th>
                        <th className="px-4 py-3">Category</th>
                        <th className="px-4 py-3">Price &amp; Prep</th>
                        <th className="px-4 py-3">Availability</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredItems.map((item) => (
                        <tr key={item.id} className="border-b last:border-none">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <img
                                src={item.image_url || ""}
                                alt={item.name}
                                className="h-12 w-12 shrink-0 rounded-lg bg-muted object-cover"
                              />
                              <div>
                                <div className="flex flex-wrap items-center gap-2 font-semibold">
                                  <VegIndicator type={item.dietary_type} />
                                  <span>{item.name}</span>
                                  <AvailabilityBadge status={item.availability_status} />
                                </div>
                                {item.track_inventory && item.available_quantity !== null && (
                                  <div className="text-xs text-muted-foreground">
                                    Stock: {item.available_quantity}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant="secondary">
                              {item.food_categories?.name ?? "General"}
                            </Badge>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-semibold">
                              {formatCurrency(item.current_price, sym, code)}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              Prep {item.prep_time_minutes}m
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <Select
                              className="h-8 w-40 text-xs"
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
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-end gap-1.5">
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
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </CardContent>
              </Card>

              <div className="space-y-3 md:hidden">
                {filteredItems.map((item) => (
                  <Card key={item.id}>
                    <CardContent className="flex flex-col gap-3 p-4">
                      <div className="flex items-center gap-3">
                        <img
                          src={item.image_url || ""}
                          alt={item.name}
                          className="h-14 w-14 shrink-0 rounded-lg bg-muted object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2 font-semibold">
                            <VegIndicator type={item.dietary_type} />
                            <span>{item.name}</span>
                            <Badge variant="secondary" className="text-[11px]">
                              {item.food_categories?.name ?? "General"}
                            </Badge>
                            <AvailabilityBadge status={item.availability_status} />
                          </div>
                          <div className="text-xs text-muted-foreground">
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
              </div>
            </>
          )}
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
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">Active Categories</CardTitle>
              {isSupabaseConfigured && missingStandardCategories.length > 0 && (
                <Button size="sm" variant="outline" disabled={seedingCats} onClick={handleSeedDefaultCategories}>
                  {seedingCats ? "Syncing..." : "Load Standard Categories"}
                </Button>
              )}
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
                  <Label htmlFor="food-name-input">Food Name</Label>
                  <Input
                    id="food-name-input"
                    required
                    value={editingItem.name ?? ""}
                    onChange={(e) => setEditingItem({ ...editingItem, name: e.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="food-category-select">Category</Label>
                  <Select
                    id="food-category-select"
                    required
                    value={editingItem.category_id ?? ""}
                    onChange={(e) =>
                      setEditingItem({ ...editingItem, category_id: e.target.value })
                    }
                  >
                    <option value="">Select category...</option>
                    {categoryOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </Select>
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
