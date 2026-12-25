import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Banknote, CheckCircle2, CreditCard, MapPin, Plus, Store, Truck } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { useBranding } from "@/context/BrandingContext";
import { useCart } from "@/context/CartContext";
import { demoStore } from "@/services/demoStore";
import { fetchAddresses, placeOnlineOrder } from "@/services/api";
import { isSupabaseConfigured, supabase } from "@/services/supabase";
import { formatCurrency } from "@/utils/formatters";
import { addressSchema } from "@/utils/validators";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Label, Textarea } from "@/components/ui/input";
import type { z } from "zod";

type AddressForm = z.infer<typeof addressSchema>;

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]')) {
      resolve(true);
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function CheckoutPage() {
  const { user, profile } = useAuth();
  const { settings } = useBranding();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const {
    items,
    orderType,
    setOrderType,
    couponCode,
    discountAmount,
    subtotal,
    taxAmount,
    deliveryCharge,
    totalAmount,
    clearCart,
  } = useCart();

  const hasRazorpayClientKey = Boolean(
    (import.meta.env.VITE_RAZORPAY_KEY_ID as string | undefined)?.trim(),
  );
  const [selectedAddressId, setSelectedAddressId] = useState<string>("");
  const [showNewAddress, setShowNewAddress] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<"razorpay" | "cod" | "cash">(() =>
    !isSupabaseConfigured || hasRazorpayClientKey
      ? "razorpay"
      : orderType === "delivery"
        ? "cod"
        : "cash",
  );
  const [pickupTime, setPickupTime] = useState("");
  const [specialInstructions, setSpecialInstructions] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [mockRazorpayOrderId, setMockRazorpayOrderId] = useState<string | null>(null);
  const [idempotencyKey] = useState(() => `web-${crypto.randomUUID()}`);

  const { data: addresses = [] } = useQuery({
    queryKey: ["addresses", user?.id],
    enabled: Boolean(user),
    queryFn: () => fetchAddresses(user!.id),
  });

  useEffect(() => {
    if (addresses.length > 0 && !selectedAddressId) {
      const def = addresses.find((a) => a.is_default) ?? addresses[0];
      setSelectedAddressId(def.id);
    }
  }, [addresses, selectedAddressId]);

  useEffect(() => {
    if (orderType === "takeaway" && paymentMethod === "cod") {
      setPaymentMethod("cash");
    } else if (orderType === "delivery" && paymentMethod === "cash") {
      setPaymentMethod("cod");
    }
  }, [orderType, paymentMethod]);

  const {
    register,
    handleSubmit: handleAddAddressSubmit,
    reset: resetAddrForm,
    formState: { errors: addrErrors },
  } = useForm<AddressForm>({
    resolver: zodResolver(addressSchema),
    defaultValues: {
      label: "Home",
      recipient_name: profile?.full_name ?? "",
      mobile: profile?.mobile ?? "",
    },
  });

  const onSaveAddress = async (vals: AddressForm) => {
    if (!user) return;
    if (!isSupabaseConfigured) {
      const id = `addr-${Date.now()}`;
      demoStore.addresses.push({
        id,
        user_id: user.id,
        label: vals.label,
        recipient_name: vals.recipient_name,
        mobile: vals.mobile,
        address_line: vals.address_line,
        landmark: vals.landmark || null,
        city: vals.city,
        pin_code: vals.pin_code,
        lat: null,
        lng: null,
        is_default: false,
      });
      toast.success("Address saved in preview");
      await queryClient.invalidateQueries({ queryKey: ["addresses", user.id] });
      setSelectedAddressId(id);
      setShowNewAddress(false);
      resetAddrForm();
      return;
    }
    const { data, error } = await supabase
      .from("addresses")
      .insert({
        user_id: user.id,
        label: vals.label,
        recipient_name: vals.recipient_name,
        mobile: vals.mobile,
        address_line: vals.address_line,
        landmark: vals.landmark || null,
        city: vals.city,
        pin_code: vals.pin_code,
        is_default: addresses.length === 0,
      })
      .select()
      .single();

    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Address saved");
    await queryClient.invalidateQueries({ queryKey: ["addresses", user.id] });
    setSelectedAddressId(data.id);
    setShowNewAddress(false);
    resetAddrForm();
  };

  const handlePlaceOrder = async () => {
    if (items.length === 0) {
      toast.error("Your cart is empty");
      return;
    }
    if (orderType === "delivery" && !selectedAddressId) {
      toast.error("Please select or add a delivery address");
      return;
    }

    setSubmitting(true);
    try {
      const orderRes = await placeOnlineOrder({
        orderType,
        paymentMethod,
        addressId: orderType === "delivery" ? selectedAddressId : null,
        pickupTime:
          orderType === "takeaway" && pickupTime
            ? new Date(pickupTime).toISOString()
            : null,
        couponCode: couponCode || null,
        specialInstructions: specialInstructions || null,
        idempotencyKey,
        items: items.map((it) => ({
          food_item_id: it.food_item_id,
          quantity: it.quantity,
          customization_ids: it.customizations.map((c) => c.id),
          special_instructions: it.special_instructions,
        })),
      });

      await queryClient.invalidateQueries({ queryKey: ["orders"] });

      if (paymentMethod === "razorpay") {
        if (!isSupabaseConfigured) {
          setMockRazorpayOrderId(orderRes.order_id);
          return;
        }
        const loaded = await loadRazorpayScript();
        if (!loaded) {
          toast.warning(
            `Order ${orderRes.order_number} placed! Could not load Razorpay checkout — payment saved as Pending.`,
          );
          clearCart();
          navigate(`/orders/${orderRes.order_id}`);
          return;
        }

        const { data: rzpOrder, error: rzpErr } = await supabase.functions.invoke(
          "create-razorpay-order",
          { body: { order_id: orderRes.order_id } },
        );

        if (rzpErr || !rzpOrder?.razorpay_order_id) {
          const rawMsg = rzpOrder?.error || rzpErr?.message || "";
          const friendly = rawMsg.toLowerCase().includes("edge function")
            ? `Order ${orderRes.order_number} placed! Online payment (Razorpay Edge Function) is not deployed yet — payment is marked Pending.`
            : rawMsg ||
              `Order ${orderRes.order_number} placed! Online payment gateway is not configured yet — saved as Pending Payment.`;
          toast.warning(friendly);
          clearCart();
          navigate(`/orders/${orderRes.order_id}`);
          return;
        }

        const RazorpayCtor = (window as unknown as { Razorpay: new (opts: Record<string, unknown>) => { open: () => void } }).Razorpay;
        const rzp = new RazorpayCtor({
          key: rzpOrder.key_id || import.meta.env.VITE_RAZORPAY_KEY_ID,
          amount: rzpOrder.amount,
          currency: rzpOrder.currency,
          name: settings.name,
          description: `Order ${orderRes.order_number}`,
          order_id: rzpOrder.razorpay_order_id,
          prefill: {
            name: profile?.full_name || "",
            email: profile?.email || "",
            contact: profile?.mobile || "",
          },
          handler: async (response: {
            razorpay_order_id: string;
            razorpay_payment_id: string;
            razorpay_signature: string;
          }) => {
            const { error: verifyErr } = await supabase.functions.invoke(
              "verify-razorpay-payment",
              {
                body: {
                  order_id: orderRes.order_id,
                  ...response,
                },
              },
            );
            if (verifyErr) {
              toast.error("Payment verification pending webhook confirmation.");
            } else {
              toast.success("Payment verified and order confirmed!");
            }
            clearCart();
            navigate(`/orders/${orderRes.order_id}`);
          },
          modal: {
            ondismiss: () => {
              toast.info("Payment cancelled. You can retry payment from Order Details.");
              clearCart();
              navigate(`/orders/${orderRes.order_id}`);
            },
          },
        });
        rzp.open();
        return;
      }

      toast.success(
        `Order ${orderRes.order_number} placed! Token: ${orderRes.token_number}`,
      );
      clearCart();
      navigate(`/orders/${orderRes.order_id}`);
    } catch (err) {
      toast.error((err as Error).message || "Could not place order");
    } finally {
      setSubmitting(false);
    }
  };

  const sym = settings.currency_symbol;
  const code = settings.currency_code;

  return (
    <div className="container max-w-5xl py-8">
      <h1 className="mb-6 text-2xl font-bold">Checkout &amp; Complete Bill</h1>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          {/* Fulfillment Mode */}
          <Card>
            <CardHeader>
              <CardTitle>1. Fulfillment Method</CardTitle>
              <CardDescription>Choose Home Delivery or Takeaway / Self Pickup.</CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setOrderType("delivery")}
                className={`flex flex-col items-start gap-1 rounded-xl border p-4 text-left transition-all ${
                  orderType === "delivery" ? "border-primary bg-accent" : "hover:bg-muted"
                }`}
              >
                <Truck className="h-5 w-5 text-primary" />
                <span className="font-semibold">Home Delivery</span>
                <span className="text-xs text-muted-foreground">
                  Est. {settings.prep_time_minutes + 20} mins
                </span>
              </button>

              <button
                type="button"
                onClick={() => setOrderType("takeaway")}
                className={`flex flex-col items-start gap-1 rounded-xl border p-4 text-left transition-all ${
                  orderType === "takeaway" ? "border-primary bg-accent" : "hover:bg-muted"
                }`}
              >
                <Store className="h-5 w-5 text-primary" />
                <span className="font-semibold">Takeaway / Self Pickup</span>
                <span className="text-xs text-muted-foreground">
                  Zero delivery fee • Instant token
                </span>
              </button>
            </CardContent>
          </Card>

          {/* Delivery Address OR Takeaway Info */}
          {orderType === "delivery" ? (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>2. Delivery Address</CardTitle>
                  <CardDescription>Select a saved address or add a new one.</CardDescription>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setShowNewAddress((s) => !s)}
                >
                  <Plus className="mr-1 h-4 w-4" /> New Address
                </Button>
              </CardHeader>
              <CardContent className="space-y-4">
                {addresses.map((addr) => (
                  <label
                    key={addr.id}
                    className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 ${
                      selectedAddressId === addr.id ? "border-primary bg-accent/60" : ""
                    }`}
                  >
                    <input
                      type="radio"
                      name="address"
                      checked={selectedAddressId === addr.id}
                      onChange={() => setSelectedAddressId(addr.id)}
                      className="mt-1"
                    />
                    <div className="text-sm">
                      <div className="font-semibold">
                        {addr.label} • {addr.recipient_name} ({addr.mobile})
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {addr.address_line}
                        {addr.landmark ? `, Near ${addr.landmark}` : ""}, {addr.city} -{" "}
                        {addr.pin_code}
                      </div>
                    </div>
                  </label>
                ))}

                {showNewAddress && (
                  <form
                    onSubmit={handleAddAddressSubmit(onSaveAddress)}
                    className="space-y-3 rounded-xl border bg-muted/30 p-4"
                  >
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div>
                        <Label>Label</Label>
                        <Input placeholder="Home / Work" {...register("label")} />
                        {addrErrors.label && (
                          <p className="text-xs text-destructive">{addrErrors.label.message}</p>
                        )}
                      </div>
                      <div>
                        <Label>Recipient Name</Label>
                        <Input {...register("recipient_name")} />
                        {addrErrors.recipient_name && (
                          <p className="text-xs text-destructive">{addrErrors.recipient_name.message}</p>
                        )}
                      </div>
                      <div>
                        <Label>Mobile</Label>
                        <Input {...register("mobile")} />
                        {addrErrors.mobile && (
                          <p className="text-xs text-destructive">{addrErrors.mobile.message}</p>
                        )}
                      </div>
                    </div>
                    <div>
                      <Label>Full Street Address</Label>
                      <Input placeholder="House/Flat No, Street, Area" {...register("address_line")} />
                      {addrErrors.address_line && (
                        <p className="text-xs text-destructive">{addrErrors.address_line.message}</p>
                      )}
                    </div>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div>
                        <Label>Landmark</Label>
                        <Input placeholder="Opposite Park" {...register("landmark")} />
                      </div>
                      <div>
                        <Label>City</Label>
                        <Input {...register("city")} />
                        {addrErrors.city && (
                          <p className="text-xs text-destructive">{addrErrors.city.message}</p>
                        )}
                      </div>
                      <div>
                        <Label>PIN Code</Label>
                        <Input {...register("pin_code")} />
                        {addrErrors.pin_code && (
                          <p className="text-xs text-destructive">{addrErrors.pin_code.message}</p>
                        )}
                      </div>
                    </div>
                    <Button type="submit" size="sm">
                      Save Address
                    </Button>
                  </form>
                )}
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>2. Pickup Location &amp; Time</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-start gap-2.5 rounded-xl border bg-muted/40 p-3.5 text-sm">
                  <MapPin className="mt-0.5 h-5 w-5 text-primary shrink-0" />
                  <div>
                    <div className="font-semibold">{settings.name}</div>
                    <div className="text-xs text-muted-foreground">{settings.address}</div>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pickup-time">Preferred Pickup Time (optional)</Label>
                  <Input
                    id="pickup-time"
                    type="datetime-local"
                    value={pickupTime}
                    onChange={(e) => setPickupTime(e.target.value)}
                  />
                </div>
              </CardContent>
            </Card>
          )}

          {/* Payment Options */}
          <Card>
            <CardHeader>
              <CardTitle>3. Payment Option</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <label
                className={`flex cursor-pointer items-center justify-between rounded-xl border p-3.5 ${
                  paymentMethod === "razorpay" ? "border-primary bg-accent/60" : ""
                }`}
              >
                <div className="flex items-center gap-3">
                  <input
                    type="radio"
                    name="payment"
                    checked={paymentMethod === "razorpay"}
                    onChange={() => setPaymentMethod("razorpay")}
                  />
                  <CreditCard className="h-5 w-5 text-primary" />
                  <div>
                    <div className="text-sm font-semibold">Razorpay Online Payment</div>
                    <div className="text-xs text-muted-foreground">
                      UPI, Cards, Netbanking, Wallets
                      {isSupabaseConfigured && !hasRazorpayClientKey
                        ? " (requires Supabase Edge Function)"
                        : ""}
                    </div>
                  </div>
                </div>
              </label>

              {orderType === "delivery" ? (
                <label
                  className={`flex cursor-pointer items-center justify-between rounded-xl border p-3.5 ${
                    paymentMethod === "cod" ? "border-primary bg-accent/60" : ""
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <input
                      type="radio"
                      name="payment"
                      checked={paymentMethod === "cod"}
                      onChange={() => setPaymentMethod("cod")}
                    />
                    <Banknote className="h-5 w-5 text-emerald-600" />
                    <div>
                      <div className="text-sm font-semibold">Cash on Delivery (COD)</div>
                      <div className="text-xs text-muted-foreground">Pay cash to delivery partner</div>
                    </div>
                  </div>
                </label>
              ) : (
                <label
                  className={`flex cursor-pointer items-center justify-between rounded-xl border p-3.5 ${
                    paymentMethod === "cash" ? "border-primary bg-accent/60" : ""
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <input
                      type="radio"
                      name="payment"
                      checked={paymentMethod === "cash"}
                      onChange={() => setPaymentMethod("cash")}
                    />
                    <Banknote className="h-5 w-5 text-emerald-600" />
                    <div>
                      <div className="text-sm font-semibold">Cash at Restaurant Counter</div>
                      <div className="text-xs text-muted-foreground">Pay when picking up your order</div>
                    </div>
                  </div>
                </label>
              )}

              <div className="pt-2 space-y-1.5">
                <Label htmlFor="order-notes">Delivery / Cooking Instructions</Label>
                <Textarea
                  id="order-notes"
                  value={specialInstructions}
                  onChange={(e) => setSpecialInstructions(e.target.value)}
                  placeholder="Ring doorbell once, pack cutlery..."
                />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Bill Summary */}
        <div className="lg:col-span-5">
          <Card className="sticky top-24">
            <CardHeader>
              <CardTitle>Order Summary &amp; Final Bill</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="max-h-64 space-y-2.5 overflow-y-auto pr-1">
                {items.map((it) => {
                  const unit =
                    it.unit_price +
                    it.customizations.reduce((s, c) => s + c.additional_price, 0);
                  return (
                    <div key={it.key} className="flex justify-between text-sm">
                      <div>
                        <span className="font-medium">
                          {it.quantity}× {it.name}
                        </span>
                        {it.customizations.length > 0 && (
                          <div className="text-xs text-muted-foreground">
                            {it.customizations.map((c) => c.option_name).join(", ")}
                          </div>
                        )}
                      </div>
                      <span className="font-medium">
                        {formatCurrency(unit * it.quantity, sym, code)}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-1.5 border-t pt-3 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Subtotal</span>
                  <span>{formatCurrency(subtotal, sym, code)}</span>
                </div>
                {discountAmount > 0 && (
                  <div className="flex justify-between text-emerald-600">
                    <span>Coupon ({couponCode})</span>
                    <span>-{formatCurrency(discountAmount, sym, code)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Tax ({settings.tax_rate_percent}%)</span>
                  <span>{formatCurrency(taxAmount, sym, code)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Delivery Fee</span>
                  <span>
                    {deliveryCharge === 0 ? "Free" : formatCurrency(deliveryCharge, sym, code)}
                  </span>
                </div>
                <div className="flex justify-between border-t pt-2.5 text-lg font-bold">
                  <span>Payable Total</span>
                  <span>{formatCurrency(totalAmount, sym, code)}</span>
                </div>
              </div>

              <Button
                className="w-full gap-2"
                size="lg"
                disabled={submitting || items.length === 0 || !settings.is_open}
                onClick={handlePlaceOrder}
              >
                <CheckCircle2 className="h-5 w-5" />
                {!settings.is_open
                  ? "Restaurant Currently Closed"
                  : submitting
                    ? "Placing Order..."
                    : `Place Order (${formatCurrency(totalAmount, sym, code)})`}
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>

      {mockRazorpayOrderId && (
        <Dialog open onOpenChange={() => setMockRazorpayOrderId(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Razorpay Sandbox Preview</DialogTitle>
              <DialogDescription>
                Simulates Razorpay payment checkout for {formatCurrency(totalAmount, sym, code)} without API keys.
              </DialogDescription>
            </DialogHeader>
            <div className="flex gap-3 pt-2">
              <Button
                className="flex-1"
                onClick={() => {
                  demoStore.recordPayment(mockRazorpayOrderId, "razorpay", totalAmount);
                  toast.success("Mock Razorpay payment verified & order placed!");
                  const target = mockRazorpayOrderId;
                  setMockRazorpayOrderId(null);
                  clearCart();
                  navigate(`/orders/${target}`);
                }}
              >
                Simulate Payment Success
              </Button>
              <Button
                variant="outline"
                className="flex-1"
                onClick={() => {
                  const target = mockRazorpayOrderId;
                  setMockRazorpayOrderId(null);
                  toast.info("Payment marked pending");
                  clearCart();
                  navigate(`/orders/${target}`);
                }}
              >
                Pay Later / Pending
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
