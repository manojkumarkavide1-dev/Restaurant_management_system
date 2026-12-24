import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Plus } from "lucide-react";
import { toast } from "sonner";
import { demoStore } from "@/services/demoStore";
import { fetchInventoryItems, fetchMenuItems } from "@/services/api";
import { isSupabaseConfigured, supabase } from "@/services/supabase";
import { useBranding } from "@/context/BrandingContext";
import { formatDateTime } from "@/utils/formatters";
import type { InventoryMovementType } from "@/types/domain";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { Select, Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/controls";

export function InventoryPage() {
  const { settings } = useBranding();
  const queryClient = useQueryClient();

  const [newIng, setNewIng] = useState({
    name: "",
    sku: "",
    unit: "kg",
    current_stock: 10,
    reorder_level: 3,
    cost_per_unit: 100,
    supplier_name: "",
  });

  const [adjItemId, setAdjItemId] = useState("");
  const [adjType, setAdjType] = useState<InventoryMovementType>("addition");
  const [adjQty, setAdjQty] = useState(5);
  const [adjNotes, setAdjNotes] = useState("");

  const [recipeFoodId, setRecipeFoodId] = useState("");
  const [recipeInvId, setRecipeInvId] = useState("");
  const [recipeQty, setRecipeQty] = useState(0.2);

  const { data: items = [] } = useQuery({
    queryKey: ["inventory_items"],
    queryFn: fetchInventoryItems,
  });

  const { data: foods = [] } = useQuery({
    queryKey: ["food_items", "admin"],
    queryFn: () => fetchMenuItems(false),
  });

  const { data: movements = [] } = useQuery({
    queryKey: ["inventory_movements"],
    queryFn: async () => {
      if (!isSupabaseConfigured) return [];
      const { data } = await supabase
        .from("inventory_movements")
        .select("*, inventory_items(name, unit)")
        .order("created_at", { ascending: false })
        .limit(60);
      return data ?? [];
    },
  });

  const { data: recipes = [] } = useQuery({
    queryKey: ["food_ingredients"],
    queryFn: async () => {
      if (!isSupabaseConfigured) return [];
      const { data } = await supabase
        .from("food_ingredients")
        .select("*, food_items(name), inventory_items(name, unit)");
      return data ?? [];
    },
  });

  const lowStock = items.filter((i) => Number(i.current_stock) <= Number(i.reorder_level));

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["inventory_items"] });
    queryClient.invalidateQueries({ queryKey: ["inventory_movements"] });
    queryClient.invalidateQueries({ queryKey: ["food_ingredients"] });
  };

  const handleAddIngredient = async (e: React.FormEvent) => {
    e.preventDefault();
    const { error } = await supabase.from("inventory_items").insert(newIng);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Ingredient added");
    setNewIng({ name: "", sku: "", unit: "kg", current_stock: 10, reorder_level: 3, cost_per_unit: 100, supplier_name: "" });
    refresh();
  };

  const handleAdjustStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjItemId) return;
    if (!isSupabaseConfigured) {
      demoStore.adjustInventory(adjItemId, adjType, adjQty);
      toast.success("Stock adjusted (Preview)");
      setAdjNotes("");
      refresh();
      return;
    }
    const { error } = await supabase.rpc("adjust_inventory_stock", {
      p_inventory_item_id: adjItemId,
      p_movement_type: adjType,
      p_quantity: adjQty,
      p_notes: adjNotes || null,
    });
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Stock adjusted");
    setAdjNotes("");
    refresh();
  };

  const handleLinkRecipe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recipeFoodId || !recipeInvId) return;
    const { error } = await supabase.from("food_ingredients").upsert(
      {
        food_item_id: recipeFoodId,
        inventory_item_id: recipeInvId,
        quantity_required: recipeQty,
      },
      { onConflict: "food_item_id,inventory_item_id" },
    );
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Recipe linked to dish");
    refresh();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Inventory &amp; Recipe Management</h1>
        <p className="text-xs text-muted-foreground">
          Track ingredients, suppliers, wastage, automatic order deductions, and low-stock alerts.
        </p>
      </div>

      {lowStock.length > 0 && (
        <Card className="border-amber-300 bg-amber-50">
          <CardContent className="flex flex-wrap items-center gap-2 p-4 text-xs text-amber-900">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            <strong>Low Stock Alerts:</strong>
            {lowStock.map((i) => (
              <Badge key={i.id} variant="warning">
                {i.name}: {i.current_stock} {i.unit}
              </Badge>
            ))}
          </CardContent>
        </Card>
      )}

      <Tabs defaultValue="stock">
        <TabsList>
          <TabsTrigger value="stock">Ingredients ({items.length})</TabsTrigger>
          <TabsTrigger value="adjust">Stock Additions &amp; Wastage</TabsTrigger>
          <TabsTrigger value="recipes">Dish Recipes ({recipes.length})</TabsTrigger>
          <TabsTrigger value="history">Stock Movement Log</TabsTrigger>
        </TabsList>

        <TabsContent value="stock" className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-4">
            <CardHeader><CardTitle className="text-base">Add Ingredient</CardTitle></CardHeader>
            <CardContent>
              <form onSubmit={handleAddIngredient} className="space-y-3 text-sm">
                <div>
                  <Label>Ingredient Name</Label>
                  <Input required value={newIng.name} onChange={(e) => setNewIng({ ...newIng, name: e.target.value })} />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label>Unit</Label>
                    <Select value={newIng.unit} onChange={(e) => setNewIng({ ...newIng, unit: e.target.value })}>
                      <option value="kg">kg</option>
                      <option value="g">g</option>
                      <option value="l">l</option>
                      <option value="ml">ml</option>
                      <option value="pcs">pcs</option>
                    </Select>
                  </div>
                  <div>
                    <Label>Initial Stock</Label>
                    <Input type="number" step="0.01" value={newIng.current_stock} onChange={(e) => setNewIng({ ...newIng, current_stock: Number(e.target.value) })} />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label>Reorder Alert Level</Label>
                    <Input type="number" step="0.01" value={newIng.reorder_level} onChange={(e) => setNewIng({ ...newIng, reorder_level: Number(e.target.value) })} />
                  </div>
                  <div>
                    <Label>Supplier Name</Label>
                    <Input value={newIng.supplier_name} onChange={(e) => setNewIng({ ...newIng, supplier_name: e.target.value })} />
                  </div>
                </div>
                <Button type="submit" className="w-full"><Plus className="mr-1 h-4 w-4" /> Add Ingredient</Button>
              </form>
            </CardContent>
          </Card>

          <Card className="lg:col-span-8">
            <CardHeader><CardTitle className="text-base">Current Inventory Levels</CardTitle></CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="py-2">Ingredient</th>
                    <th className="py-2">Stock</th>
                    <th className="py-2">Reorder At</th>
                    <th className="py-2">Supplier</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((i) => {
                    const low = Number(i.current_stock) <= Number(i.reorder_level);
                    return (
                      <tr key={i.id} className="border-b last:border-none">
                        <td className="py-2.5 font-semibold">{i.name}</td>
                        <td className="py-2.5">{i.current_stock} {i.unit}</td>
                        <td className="py-2.5">{i.reorder_level} {i.unit}</td>
                        <td className="py-2.5">{i.supplier_name || "—"}</td>
                        <td className="py-2.5">
                          <Badge variant={low ? "destructive" : "success"}>
                            {low ? "Low Stock" : "Healthy"}
                          </Badge>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="adjust">
          <Card className="max-w-lg">
            <CardHeader><CardTitle className="text-base">Record Stock Addition / Wastage / Adjustment</CardTitle></CardHeader>
            <CardContent>
              <form onSubmit={handleAdjustStock} className="space-y-3 text-sm">
                <div>
                  <Label>Ingredient</Label>
                  <Select value={adjItemId} onChange={(e) => setAdjItemId(e.target.value)}>
                    <option value="">Select ingredient...</option>
                    {items.map((i) => (
                      <option key={i.id} value={i.id}>{i.name} ({i.current_stock} {i.unit})</option>
                    ))}
                  </Select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label>Movement Type</Label>
                    <Select value={adjType} onChange={(e) => setAdjType(e.target.value as InventoryMovementType)}>
                      <option value="addition">Stock Addition (+)</option>
                      <option value="wastage">Wastage (-)</option>
                      <option value="adjustment">Manual Adjustment (+/-)</option>
                    </Select>
                  </div>
                  <div>
                    <Label>Quantity</Label>
                    <Input type="number" step="0.001" value={adjQty} onChange={(e) => setAdjQty(Number(e.target.value))} />
                  </div>
                </div>
                <div>
                  <Label>Notes / Reason</Label>
                  <Input value={adjNotes} onChange={(e) => setAdjNotes(e.target.value)} placeholder="Morning restock or spoilage" />
                </div>
                <Button type="submit">Submit Stock Entry</Button>
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="recipes" className="grid gap-6 md:grid-cols-2">
          <Card>
            <CardHeader><CardTitle className="text-base">Link Ingredient to Food Item</CardTitle></CardHeader>
            <CardContent>
              <form onSubmit={handleLinkRecipe} className="space-y-3 text-sm">
                <div>
                  <Label>Food Dish</Label>
                  <Select value={recipeFoodId} onChange={(e) => setRecipeFoodId(e.target.value)}>
                    <option value="">Select dish...</option>
                    {foods.map((f) => (
                      <option key={f.id} value={f.id}>{f.name}</option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label>Ingredient</Label>
                  <Select value={recipeInvId} onChange={(e) => setRecipeInvId(e.target.value)}>
                    <option value="">Select ingredient...</option>
                    {items.map((i) => (
                      <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label>Quantity Required Per Dish Unit</Label>
                  <Input type="number" step="0.001" value={recipeQty} onChange={(e) => setRecipeQty(Number(e.target.value))} />
                </div>
                <Button type="submit">Save Recipe Mapping</Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">Configured Dish Recipes</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-xs">
              {recipes.map((r: Record<string, unknown>) => (
                <div key={String(r.id)} className="flex justify-between border-b pb-2">
                  <span className="font-medium">
                    {(r.food_items as { name?: string } | null)?.name} →{" "}
                    {(r.inventory_items as { name?: string } | null)?.name}
                  </span>
                  <span>
                    {String(r.quantity_required)}{" "}
                    {(r.inventory_items as { unit?: string } | null)?.unit}
                  </span>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="history">
          <Card>
            <CardContent className="overflow-x-auto pt-4">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="py-2">Date</th>
                    <th className="py-2">Ingredient</th>
                    <th className="py-2">Type</th>
                    <th className="py-2">Delta</th>
                    <th className="py-2">Balance After</th>
                    <th className="py-2">Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {movements.map((m: Record<string, unknown>) => (
                    <tr key={String(m.id)} className="border-b last:border-none">
                      <td className="py-2">{formatDateTime(String(m.created_at), settings.timezone)}</td>
                      <td className="py-2 font-medium">
                        {(m.inventory_items as { name?: string } | null)?.name}
                      </td>
                      <td className="py-2 uppercase">{String(m.movement_type).replace(/_/g, " ")}</td>
                      <td className={`py-2 font-bold ${Number(m.quantity_delta) < 0 ? "text-destructive" : "text-emerald-700"}`}>
                        {Number(m.quantity_delta) > 0 ? `+${m.quantity_delta}` : String(m.quantity_delta)}
                      </td>
                      <td className="py-2">{String(m.balance_after)}</td>
                      <td className="py-2 text-muted-foreground">{String(m.notes || "—")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
