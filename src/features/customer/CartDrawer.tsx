import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Minus, Plus, ShoppingBag, Tag, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { useBranding } from "@/context/BrandingContext";
import { useCart } from "@/context/CartContext";
import { validateCouponServer } from "@/services/api";
import { formatCurrency } from "@/utils/formatters";
import { VegIndicator } from "@/components/shared/StatusIndicators";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function CartDrawer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const { settings } = useBranding();
  const navigate = useNavigate();
  const {
    items,
    orderType,
    setOrderType,
    couponCode,
    discountAmount,
    setCoupon,
    clearCoupon,
    updateQuantity,
    removeItem,
    subtotal,
    taxAmount,
    deliveryCharge,
    totalAmount,
  } = useCart();

  const [couponInput, setCouponInput] = useState(couponCode);
  const [applyingCoupon, setApplyingCoupon] = useState(false);

  if (!open) return null;

  const sym = settings.currency_symbol;
  const code = settings.currency_code;

  const handleApplyCoupon = async () => {
    if (!couponInput.trim()) return;
    setApplyingCoupon(true);
    try {
      const payloadItems = items.map((it) => {
        const custSum = it.customizations.reduce((s, c) => s + c.additional_price, 0);
        return {
          food_item_id: it.food_item_id,
          line_total: (it.unit_price + custSum) * it.quantity,
        };
      });
      const res = await validateCouponServer(couponInput, user?.id, subtotal, payloadItems);
      if (!res.valid) {
        toast.error(res.message);
        return;
      }
      setCoupon(couponInput, Number(res.discount_amount ?? 0));
      toast.success(res.message);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setApplyingCoupon(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs">
      <div className="flex h-full w-full max-w-md flex-col bg-card shadow-2xl">
        <div className="flex items-center justify-between border-b px-5 py-4">
          <div className="flex items-center gap-2 font-bold">
            <ShoppingBag className="h-5 w-5 text-primary" />
            <span>Your Cart ({items.reduce((s, i) => s + i.quantity, 0)})</span>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose}>
            <X className="h-5 w-5" />
          </Button>
        </div>

        <div className="border-b px-5 py-3">
          <div className="grid grid-cols-2 gap-2 rounded-lg bg-muted p-1">
            <button
              onClick={() => setOrderType("delivery")}
              className={`rounded-md py-1.5 text-xs font-semibold transition-colors ${
                orderType === "delivery" ? "bg-background shadow-sm" : "text-muted-foreground"
              }`}
            >
              Home Delivery
            </button>
            <button
              onClick={() => setOrderType("takeaway")}
              className={`rounded-md py-1.5 text-xs font-semibold transition-colors ${
                orderType === "takeaway" ? "bg-background shadow-sm" : "text-muted-foreground"
              }`}
            >
              Takeaway (Self Pickup)
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-5">
          {items.length === 0 ? (
            <div className="py-16 text-center text-sm text-muted-foreground">
              Your cart is empty. Add delicious dishes from the menu!
            </div>
          ) : (
            items.map((item) => {
              const unitPlusCust =
                item.unit_price +
                item.customizations.reduce((s, c) => s + c.additional_price, 0);
              return (
                <div key={item.key} className="rounded-xl border p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex items-center gap-1.5 font-medium text-sm">
                        <VegIndicator type={item.dietary_type} />
                        <span>{item.name}</span>
                      </div>
                      {item.customizations.length > 0 && (
                        <p className="text-xs text-muted-foreground">
                          {item.customizations.map((c) => c.option_name).join(", ")}
                        </p>
                      )}
                      {item.special_instructions && (
                        <p className="text-[11px] italic text-muted-foreground">
                          Note: {item.special_instructions}
                        </p>
                      )}
                    </div>
                    <button
                      onClick={() => removeItem(item.key)}
                      className="text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="mt-3 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Button
                        size="icon"
                        variant="outline"
                        className="h-7 w-7"
                        onClick={() => updateQuantity(item.key, item.quantity - 1)}
                      >
                        <Minus className="h-3 w-3" />
                      </Button>
                      <span className="w-6 text-center text-sm font-semibold">
                        {item.quantity}
                      </span>
                      <Button
                        size="icon"
                        variant="outline"
                        className="h-7 w-7"
                        onClick={() => updateQuantity(item.key, item.quantity + 1)}
                      >
                        <Plus className="h-3 w-3" />
                      </Button>
                    </div>
                    <span className="text-sm font-bold">
                      {formatCurrency(unitPlusCust * item.quantity, sym, code)}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {items.length > 0 && (
          <div className="space-y-4 border-t bg-muted/20 p-5">
            {/* Coupon Input */}
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Tag className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={couponInput}
                  onChange={(e) => setCouponInput(e.target.value)}
                  placeholder="Promo code"
                  className="h-9 pl-8 text-xs uppercase"
                />
              </div>
              {couponCode ? (
                <Button size="sm" variant="outline" onClick={() => { clearCoupon(); setCouponInput(""); }}>
                  Remove
                </Button>
              ) : (
                <Button size="sm" variant="secondary" disabled={applyingCoupon} onClick={handleApplyCoupon}>
                  Apply
                </Button>
              )}
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Subtotal</span>
                <span>{formatCurrency(subtotal, sym, code)}</span>
              </div>
              {discountAmount > 0 && (
                <div className="flex justify-between text-emerald-600 font-medium">
                  <span>Discount ({couponCode})</span>
                  <span>-{formatCurrency(discountAmount, sym, code)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-muted-foreground">Tax ({settings.tax_rate_percent}%)</span>
                <span>{formatCurrency(taxAmount, sym, code)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Delivery Charge</span>
                <span>
                  {deliveryCharge === 0 ? "Free" : formatCurrency(deliveryCharge, sym, code)}
                </span>
              </div>
              <div className="flex justify-between border-t pt-2 text-base font-bold">
                <span>Total</span>
                <span>{formatCurrency(totalAmount, sym, code)}</span>
              </div>
            </div>

            <Button
              className="w-full"
              size="lg"
              onClick={() => {
                onClose();
                navigate("/checkout");
              }}
            >
              Proceed to Checkout
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
