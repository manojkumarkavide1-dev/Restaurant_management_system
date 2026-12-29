import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Download,
  Minus,
  Plus,
  Printer,
  Search,
  Trash2,
  UserPlus,
  Utensils,
} from "lucide-react";
import { toast } from "sonner";
import { useBranding } from "@/context/BrandingContext";
import {
  createPosOrder,
  fetchCategories,
  fetchCustomerDirectory,
  fetchMenuItems,
  fetchOrderById,
  fetchRestaurantTables,
  transitionOrderStatus,
} from "@/services/api";
import { downloadOrderInvoicePdf, formatCurrency } from "@/utils/formatters";
import type {
  CartCustomization,
  CartItem,
  DietaryType,
  FoodItem,
  Order,
  OrderSource,
  OrderType,
  PaymentMethod,
} from "@/types/domain";
import { AvailabilityBadge, VegIndicator } from "@/components/shared/StatusIndicators";
import { PrintReceipt } from "@/components/shared/PrintReceipt";
import { CustomizationDialog } from "@/features/customer/MenuCatalog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Select, Switch } from "@/components/ui/controls";

interface PosPaymentLine {
  id: string;
  payment_method: PaymentMethod;
  amount: number;
  mark_collected: boolean;
  reference_number: string;
}

export function PosTerminalPage() {
  const { settings } = useBranding();
  const queryClient = useQueryClient();

  const [selectedCat, setSelectedCat] = useState("all");
  const [dietary, setDietary] = useState<"all" | DietaryType>("all");
  const [search, setSearch] = useState("");
  const [customizing, setCustomizing] = useState<FoodItem | null>(null);

  // Order builder state
  const [orderSource, setOrderSource] = useState<OrderSource>("admin_pos");
  const [orderType, setOrderType] = useState<OrderType>("dine_in");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [customerMode, setCustomerMode] = useState<"guest" | "existing">("guest");
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [guestName, setGuestName] = useState("Walk-in Guest");
  const [guestPhone, setGuestPhone] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [tableId, setTableId] = useState("");
  const [guestCount, setGuestCount] = useState(2);
  const [pickupTime, setPickupTime] = useState("");
  const [deliveryLine, setDeliveryLine] = useState("");
  const [deliveryCity, setDeliveryCity] = useState("");
  const [deliveryPin, setDeliveryPin] = useState("");
  const [manualDiscount, setManualDiscount] = useState(0);
  const [specialInstructions, setSpecialInstructions] = useState("");
  const [sendToKitchen, setSendToKitchen] = useState(true);
  const [paymentLines, setPaymentLines] = useState<PosPaymentLine[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(() => `pos-${crypto.randomUUID()}`);
  const [createdOrder, setCreatedOrder] = useState<Order | null>(null);

  const { data: categories = [] } = useQuery({
    queryKey: ["food_categories", "active"],
    queryFn: () => fetchCategories(false),
  });

  const { data: menuItems = [] } = useQuery({
    queryKey: ["food_items", "public"],
    queryFn: () => fetchMenuItems(false),
  });

  const { data: customers = [] } = useQuery({
    queryKey: ["profiles", "directory"],
    queryFn: fetchCustomerDirectory,
  });

  const { data: tables = [] } = useQuery({
    queryKey: ["restaurant_tables"],
    queryFn: fetchRestaurantTables,
  });

  const filteredMenu = useMemo(() => {
    const q = search.trim().toLowerCase();
    return menuItems.filter((item) => {
      if (selectedCat !== "all" && item.category_id !== selectedCat) return false;
      if (dietary !== "all" && item.dietary_type !== dietary) return false;
      if (q && !item.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [menuItems, selectedCat, dietary, search]);

  const addToPosCart = (
    food: FoodItem,
    qty = 1,
    customizations: CartCustomization[] = [],
    notes?: string,
  ) => {
    if (food.availability_status !== "available") {
      toast.error(`${food.name} is ${food.availability_status.replace("_", " ")}`);
      return;
    }
    const key = `${food.id}::${customizations.map((c) => c.id).sort().join(",")}::${notes ?? ""}`;
    setCart((prev) => {
      const existing = prev.find((i) => i.key === key);
      if (existing) {
        return prev.map((i) => (i.key === key ? { ...i, quantity: i.quantity + qty } : i));
      }
      return [
        ...prev,
        {
          key,
          food_item_id: food.id,
          name: food.name,
          image_url: food.image_url,
          dietary_type: food.dietary_type,
          unit_price: Number(food.current_price),
          quantity: qty,
          customizations,
          special_instructions: notes,
        },
      ];
    });
  };

  const subtotal = useMemo(
    () =>
      cart.reduce((sum, it) => {
        const cust = it.customizations.reduce((s, c) => s + c.additional_price, 0);
        return sum + (it.unit_price + cust) * it.quantity;
      }, 0),
    [cart],
  );

  const discount = Math.min(Math.max(0, manualDiscount), subtotal);
  const taxable = Math.max(0, subtotal - discount);
  const tax = Number(((taxable * settings.tax_rate_percent) / 100).toFixed(2));
  const deliveryFee =
    orderType === "delivery" && cart.length > 0
      ? settings.free_delivery_above !== null && subtotal >= settings.free_delivery_above
        ? 0
        : Number(settings.delivery_charge)
      : 0;
  const totalBill = Number((taxable + tax + deliveryFee).toFixed(2));
  const collectedTotal = paymentLines
    .filter((p) => p.mark_collected)
    .reduce((s, p) => s + Number(p.amount || 0), 0);
  const remainingBalance = Math.max(0, Number((totalBill - collectedTotal).toFixed(2)));

  const addPaymentLine = (method: PaymentMethod) => {
    const defaultAmt = remainingBalance > 0 ? remainingBalance : totalBill;
    setPaymentLines((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        payment_method: method,
        amount: defaultAmt,
        mark_collected: true,
        reference_number: "",
      },
    ]);
  };

  const resetPos = () => {
    setCart([]);
    setManualDiscount(0);
    setSpecialInstructions("");
    setPaymentLines([]);
    setGuestName("Walk-in Guest");
    setGuestPhone("");
    setGuestEmail("");
    setSelectedCustomerId("");
    setIdempotencyKey(`pos-${crypto.randomUUID()}`);
  };

  const handleSubmitOrder = async () => {
    if (cart.length === 0) {
      toast.error("Add at least one dish to place an order");
      return;
    }
    if (orderType === "delivery" && (!deliveryLine.trim() || !deliveryCity.trim())) {
      toast.error("Enter delivery street address and city");
      return;
    }

    setSubmitting(true);
    try {
      const selectedTable = tables.find((t) => t.id === tableId);
      const res = await createPosOrder({
        orderSource,
        orderType,
        customerId: customerMode === "existing" && selectedCustomerId ? selectedCustomerId : null,
        guestName: customerMode === "guest" ? guestName : undefined,
        guestPhone: customerMode === "guest" ? guestPhone : undefined,
        guestEmail: customerMode === "guest" ? guestEmail : undefined,
        tableId: orderType === "dine_in" && tableId ? tableId : null,
        tableNumber: orderType === "dine_in" ? selectedTable?.table_number ?? null : null,
        guestCount: orderType === "dine_in" ? guestCount : null,
        pickupTime:
          orderType === "takeaway" && pickupTime
            ? new Date(pickupTime).toISOString()
            : null,
        deliveryAddress:
          orderType === "delivery"
            ? {
                label: "POS Delivery",
                recipient_name: guestName,
                mobile: guestPhone,
                address_line: deliveryLine,
                city: deliveryCity,
                pin_code: deliveryPin || "000000",
              }
            : null,
        manualDiscount: discount,
        specialInstructions: specialInstructions || null,
        idempotencyKey,
        items: cart.map((c) => ({
          food_item_id: c.food_item_id,
          quantity: c.quantity,
          customization_ids: c.customizations.map((x) => x.id),
          special_instructions: c.special_instructions,
        })),
        payments: paymentLines.map((p) => ({
          payment_method: p.payment_method,
          amount: Number(p.amount),
          mark_collected: p.mark_collected,
          reference_number: p.reference_number || undefined,
        })),
        sendToKitchen,
      });

      toast.success(`Order ${res.order_number} created! Token: ${res.token_number}`);
      resetPos();
      queryClient.invalidateQueries({ queryKey: ["orders"] });
      queryClient.invalidateQueries({ queryKey: ["restaurant_tables"] });

      try {
        const fullOrder = await fetchOrderById(res.order_id);
        if (fullOrder) setCreatedOrder(fullOrder);
      } catch (fetchErr) {
        toast.warning(
          `Order ${res.order_number} was saved, but receipt preview could not load: ${(fetchErr as Error).message}`,
        );
      }
    } catch (err) {
      toast.error((err as Error).message || "POS order failed");
    } finally {
      setSubmitting(false);
    }
  };

  const sym = settings.currency_symbol;
  const code = settings.currency_code;

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">POS – Create Customer Order</h1>
          <p className="text-xs text-muted-foreground">
            Place dine-in, manual takeaway, or phone delivery orders without requiring customer login.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={resetPos}>
          <Trash2 className="mr-1.5 h-4 w-4" /> Clear Cart
        </Button>
      </div>

      <div className="no-print grid gap-5 lg:grid-cols-12">
        {/* Left/Center: Menu Selector */}
        <div className="space-y-4 lg:col-span-7">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search menu items..."
                className="pl-9"
              />
            </div>
            {(["all", "veg", "non_veg", "egg"] as const).map((d) => (
              <Button
                key={d}
                size="sm"
                variant={dietary === d ? "default" : "outline"}
                onClick={() => setDietary(d)}
                className="gap-1.5"
              >
                {d !== "all" && <VegIndicator type={d} />}
                {d === "all" ? "All" : d === "non_veg" ? "Non-Veg" : d === "veg" ? "Veg" : "Egg"}
              </Button>
            ))}
          </div>

          <div className="flex gap-2 overflow-x-auto pb-1">
            <Button
              size="sm"
              variant={selectedCat === "all" ? "secondary" : "ghost"}
              onClick={() => setSelectedCat("all")}
            >
              All Categories
            </Button>
            {categories.map((cat) => (
              <Button
                key={cat.id}
                size="sm"
                variant={selectedCat === cat.id ? "secondary" : "ghost"}
                onClick={() => setSelectedCat(cat.id)}
              >
                {cat.name}
              </Button>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {filteredMenu.map((item) => {
              const avail = item.availability_status === "available";
              return (
                <Card
                  key={item.id}
                  onClick={() => {
                    if (!avail) return;
                    if (item.is_customizable || (item.food_customizations?.length ?? 0) > 0) {
                      setCustomizing(item);
                    } else {
                      addToPosCart(item);
                    }
                  }}
                  className={`cursor-pointer overflow-hidden transition-all hover:border-primary ${
                    !avail ? "opacity-60 cursor-not-allowed" : ""
                  }`}
                >
                  <div className="relative h-28 bg-muted">
                    {item.image_url ? (
                      <img src={item.image_url} alt={item.name} className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                        <Utensils className="h-6 w-6" />
                      </div>
                    )}
                    <div className="absolute left-2 top-2">
                      <VegIndicator type={item.dietary_type} />
                    </div>
                  </div>
                  <CardContent className="p-3">
                    <div className="truncate text-sm font-semibold">{item.name}</div>
                    {item.food_categories?.name && (
                      <div className="mt-1">
                        <span className="inline-block rounded bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-secondary-foreground">
                          {item.food_categories.name}
                        </span>
                      </div>
                    )}
                    <div className="mt-1 flex items-center justify-between">
                      <span className="text-sm font-bold text-primary">
                        {formatCurrency(item.current_price, sym, code)}
                      </span>
                      {!avail && <AvailabilityBadge status={item.availability_status} />}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>

        {/* Right: Cashier Order Builder */}
        <div className="space-y-4 lg:col-span-5">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Order Configuration</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label className="text-xs">Order Source</Label>
                  <Select
                    value={orderSource}
                    onChange={(e) => setOrderSource(e.target.value as OrderSource)}
                  >
                    <option value="admin_pos">Admin POS</option>
                    <option value="manual_counter">Manual Counter</option>
                  </Select>
                </div>
                <div>
                  <Label className="text-xs">Order Type</Label>
                  <Select
                    value={orderType}
                    onChange={(e) => setOrderType(e.target.value as OrderType)}
                  >
                    <option value="dine_in">Dine-In</option>
                    <option value="takeaway">Takeaway</option>
                    <option value="delivery">Home Delivery</option>
                  </Select>
                </div>
              </div>

              {/* Customer Details */}
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={customerMode === "guest" ? "default" : "outline"}
                  className="flex-1 gap-1"
                  onClick={() => setCustomerMode("guest")}
                >
                  <UserPlus className="h-3.5 w-3.5" /> Guest Customer
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={customerMode === "existing" ? "default" : "outline"}
                  className="flex-1"
                  onClick={() => setCustomerMode("existing")}
                >
                  Existing Customer
                </Button>
              </div>

              {customerMode === "existing" ? (
                <Select
                  value={selectedCustomerId}
                  onChange={(e) => setSelectedCustomerId(e.target.value)}
                >
                  <option value="">Select registered customer...</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.full_name} {c.mobile ? `(${c.mobile})` : `(${c.email})`}
                    </option>
                  ))}
                </Select>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  <Input
                    placeholder="Customer Name"
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                  />
                  <Input
                    placeholder="Mobile Number"
                    value={guestPhone}
                    onChange={(e) => setGuestPhone(e.target.value)}
                  />
                </div>
              )}

              {/* Type-specific details */}
              {orderType === "dine_in" && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label className="text-xs">Table Number</Label>
                    <Select value={tableId} onChange={(e) => setTableId(e.target.value)}>
                      <option value="">Select Table</option>
                      {tables.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.table_number} ({t.capacity} seats • {t.status})
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <Label className="text-xs">Guests</Label>
                    <Input
                      type="number"
                      min={1}
                      value={guestCount}
                      onChange={(e) => setGuestCount(Number(e.target.value) || 1)}
                    />
                  </div>
                </div>
              )}

              {orderType === "takeaway" && (
                <div>
                  <Label className="text-xs">Pickup Time (optional)</Label>
                  <Input
                    type="datetime-local"
                    value={pickupTime}
                    onChange={(e) => setPickupTime(e.target.value)}
                  />
                </div>
              )}

              {orderType === "delivery" && (
                <div className="space-y-2">
                  <Input
                    placeholder="Delivery Address Line"
                    value={deliveryLine}
                    onChange={(e) => setDeliveryLine(e.target.value)}
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      placeholder="City"
                      value={deliveryCity}
                      onChange={(e) => setDeliveryCity(e.target.value)}
                    />
                    <Input
                      placeholder="PIN Code"
                      value={deliveryPin}
                      onChange={(e) => setDeliveryPin(e.target.value)}
                    />
                  </div>
                </div>
              )}

              {/* Cart Items */}
              <div className="max-h-56 space-y-2 overflow-y-auto border-t pt-3">
                {cart.length === 0 ? (
                  <p className="py-6 text-center text-xs text-muted-foreground">
                    Tap dishes on the left to build the order.
                  </p>
                ) : (
                  cart.map((item) => {
                    const unit =
                      item.unit_price +
                      item.customizations.reduce((s, c) => s + c.additional_price, 0);
                    return (
                      <div key={item.key} className="flex items-center justify-between gap-2 rounded-lg border p-2">
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-semibold">{item.name}</div>
                          {item.customizations.length > 0 && (
                            <div className="truncate text-[10px] text-muted-foreground">
                              {item.customizations.map((c) => c.option_name).join(", ")}
                            </div>
                          )}
                          <div className="text-xs text-primary font-medium">
                            {formatCurrency(unit * item.quantity, sym, code)}
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          <Button
                            size="icon"
                            variant="outline"
                            className="h-7 w-7"
                            onClick={() =>
                              setCart((prev) =>
                                prev
                                  .map((x) =>
                                    x.key === item.key ? { ...x, quantity: x.quantity - 1 } : x,
                                  )
                                  .filter((x) => x.quantity > 0),
                              )
                            }
                          >
                            <Minus className="h-3 w-3" />
                          </Button>
                          <span className="w-6 text-center text-xs font-bold">{item.quantity}</span>
                          <Button
                            size="icon"
                            variant="outline"
                            className="h-7 w-7"
                            onClick={() =>
                              setCart((prev) =>
                                prev.map((x) =>
                                  x.key === item.key ? { ...x, quantity: x.quantity + 1 } : x,
                                ),
                              )
                            }
                          >
                            <Plus className="h-3 w-3" />
                          </Button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Discount & Notes */}
              <div className="grid grid-cols-2 gap-2 border-t pt-2">
                <div>
                  <Label className="text-xs">Manual Discount ({sym})</Label>
                  <Input
                    type="number"
                    min={0}
                    value={manualDiscount}
                    onChange={(e) => setManualDiscount(Number(e.target.value) || 0)}
                  />
                </div>
                <div className="flex items-end justify-between rounded-lg border px-3 py-2">
                  <span className="text-xs font-medium">Send to Kitchen</span>
                  <Switch checked={sendToKitchen} onCheckedChange={setSendToKitchen} />
                </div>
              </div>

              <Textarea
                placeholder="Kitchen / special order instructions..."
                value={specialInstructions}
                onChange={(e) => setSpecialInstructions(e.target.value)}
                className="min-h-[56px]"
              />

              {/* Totals */}
              <div className="space-y-1 rounded-xl bg-muted/50 p-3 text-xs">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span>{formatCurrency(subtotal, sym, code)}</span>
                </div>
                {discount > 0 && (
                  <div className="flex justify-between text-emerald-600">
                    <span>Discount</span>
                    <span>-{formatCurrency(discount, sym, code)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>Tax ({settings.tax_rate_percent}%)</span>
                  <span>{formatCurrency(tax, sym, code)}</span>
                </div>
                {deliveryFee > 0 && (
                  <div className="flex justify-between">
                    <span>Delivery</span>
                    <span>{formatCurrency(deliveryFee, sym, code)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t pt-1.5 text-base font-bold">
                  <span>Total Bill</span>
                  <span>{formatCurrency(totalBill, sym, code)}</span>
                </div>
              </div>

              {/* Multi / Partial Payment Recording (Never auto-marked collected unless cashier explicitly records) */}
              <div className="space-y-2 border-t pt-2">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold">
                    Payment Recording (Leave empty for Payment Pending)
                  </Label>
                  <span className="text-xs font-semibold text-amber-700">
                    Balance: {formatCurrency(remainingBalance, sym, code)}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(["cash", "upi", "card", "razorpay"] as const).map((m) => (
                    <Button
                      key={m}
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs uppercase"
                      onClick={() => addPaymentLine(m)}
                    >
                      + {m}
                    </Button>
                  ))}
                </div>

                {paymentLines.map((line) => (
                  <div key={line.id} className="grid grid-cols-12 items-center gap-1.5 rounded-lg border p-2">
                    <span className="col-span-2 text-xs font-bold uppercase">
                      {line.payment_method}
                    </span>
                    <Input
                      type="number"
                      className="col-span-4 h-8 text-xs"
                      value={line.amount}
                      onChange={(e) =>
                        setPaymentLines((prev) =>
                          prev.map((p) =>
                            p.id === line.id ? { ...p, amount: Number(e.target.value) } : p,
                          ),
                        )
                      }
                    />
                    <Input
                      placeholder="Ref #"
                      className="col-span-3 h-8 text-xs"
                      value={line.reference_number}
                      onChange={(e) =>
                        setPaymentLines((prev) =>
                          prev.map((p) =>
                            p.id === line.id ? { ...p, reference_number: e.target.value } : p,
                          ),
                        )
                      }
                    />
                    <label className="col-span-2 flex items-center gap-1 text-[10px]">
                      <input
                        type="checkbox"
                        checked={line.mark_collected}
                        onChange={(e) =>
                          setPaymentLines((prev) =>
                            prev.map((p) =>
                              p.id === line.id ? { ...p, mark_collected: e.target.checked } : p,
                            ),
                          )
                        }
                      />
                      Paid
                    </label>
                    <button
                      type="button"
                      className="col-span-1 text-destructive"
                      onClick={() =>
                        setPaymentLines((prev) => prev.filter((p) => p.id !== line.id))
                      }
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>

              <Button
                className="w-full gap-2"
                size="lg"
                disabled={submitting || cart.length === 0}
                onClick={handleSubmitOrder}
              >
                <CheckCircle2 className="h-5 w-5" />
                {submitting ? "Placing Order..." : `Place Order (${formatCurrency(totalBill, sym, code)})`}
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>

      {customizing && (
        <CustomizationDialog
          food={customizing}
          onClose={() => setCustomizing(null)}
          onConfirm={(qty, cust, notes) => {
            addToPosCart(customizing, qty, cust, notes);
            setCustomizing(null);
          }}
        />
      )}

      {/* Post-order Receipt & Actions Dialog */}
      {createdOrder && (
        <Dialog open onOpenChange={() => setCreatedOrder(null)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>
                Order Placed • Token {createdOrder.token_number}
              </DialogTitle>
            </DialogHeader>
            <PrintReceipt order={createdOrder} />
            <div className="no-print flex flex-wrap gap-2 pt-2">
              <Button className="flex-1 gap-1.5" onClick={() => window.print()}>
                <Printer className="h-4 w-4" /> Print Receipt
              </Button>
              <Button
                variant="outline"
                className="flex-1 gap-1.5"
                onClick={() => downloadOrderInvoicePdf(createdOrder, settings)}
              >
                <Download className="h-4 w-4" /> PDF Invoice
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={async () => {
                  const reason = window.prompt("Cancellation reason:");
                  if (!reason) return;
                  await transitionOrderStatus(createdOrder.id, "cancelled", reason);
                  toast.success("Order cancelled");
                  setCreatedOrder(null);
                }}
              >
                Cancel Order
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
