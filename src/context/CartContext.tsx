import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useBranding } from "@/context/BrandingContext";
import { isSupabaseConfigured, supabase } from "@/services/supabase";
import type { CartCustomization, CartItem, FoodItem, OrderType } from "@/types/domain";

const STORAGE_KEY = "rms_customer_cart_v1";

interface CartContextValue {
  items: CartItem[];
  orderType: "delivery" | "takeaway";
  couponCode: string;
  discountAmount: number;
  setOrderType: (type: "delivery" | "takeaway") => void;
  setCoupon: (code: string, discount: number) => void;
  clearCoupon: () => void;
  addItem: (
    food: FoodItem,
    quantity?: number,
    customizations?: CartCustomization[],
    specialInstructions?: string,
  ) => void;
  updateQuantity: (key: string, quantity: number) => void;
  removeItem: (key: string) => void;
  clearCart: () => void;
  itemCount: number;
  subtotal: number;
  taxAmount: number;
  deliveryCharge: number;
  totalAmount: number;
}

const CartContext = createContext<CartContextValue | null>(null);

function makeItemKey(
  foodId: string,
  customizations: CartCustomization[],
  instructions?: string,
): string {
  const custKey = customizations
    .map((c) => c.id)
    .sort()
    .join(",");
  return `${foodId}::${custKey}::${(instructions ?? "").trim()}`;
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { settings } = useBranding();

  const [items, setItems] = useState<CartItem[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as CartItem[]) : [];
    } catch {
      return [];
    }
  });

  const [orderType, setOrderType] = useState<"delivery" | "takeaway">("delivery");
  const [couponCode, setCouponCode] = useState("");
  const [discountAmount, setDiscountAmount] = useState(0);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Ignore storage quota errors
    }
  }, [items]);

  // Sync persisted cart for logged-in customers
  useEffect(() => {
    if (!user || !isSupabaseConfigured) return;

    let cancelled = false;
    (async () => {
      const { data: cart } = await supabase
        .from("carts")
        .select("id, order_type, coupon_code")
        .eq("user_id", user.id)
        .maybeSingle();

      if (!cart || cancelled) return;
      if (cart.order_type === "delivery" || cart.order_type === "takeaway") {
        setOrderType(cart.order_type);
      }

      const { data: dbItems } = await supabase
        .from("cart_items")
        .select("*, food_items(*)")
        .eq("cart_id", cart.id);

      if (!cancelled && dbItems && dbItems.length > 0) {
        const mapped: CartItem[] = dbItems
          .filter((row) => row.food_items)
          .map((row) => {
            const food = row.food_items as unknown as FoodItem;
            const cust = (row.selected_customizations ?? []) as CartCustomization[];
            return {
              key: makeItemKey(food.id, cust, row.special_instructions ?? undefined),
              food_item_id: food.id,
              name: food.name,
              image_url: food.image_url,
              dietary_type: food.dietary_type,
              unit_price: Number(food.current_price),
              quantity: row.quantity,
              customizations: cust,
              special_instructions: row.special_instructions ?? undefined,
            };
          });
        setItems((prev) => (prev.length === 0 ? mapped : prev));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user]);

  // Persist cart changes back to Supabase for authenticated customers
  const syncCartToServer = useCallback(
    async (nextItems: CartItem[], nextType: OrderType, nextCoupon: string) => {
      if (!user || !isSupabaseConfigured) return;
      const { data: cart } = await supabase
        .from("carts")
        .upsert(
          { user_id: user.id, order_type: nextType, coupon_code: nextCoupon || null },
          { onConflict: "user_id" },
        )
        .select("id")
        .single();

      if (!cart) return;
      await supabase.from("cart_items").delete().eq("cart_id", cart.id);
      if (nextItems.length > 0) {
        await supabase.from("cart_items").insert(
          nextItems.map((it) => ({
            cart_id: cart.id,
            food_item_id: it.food_item_id,
            quantity: it.quantity,
            selected_customizations: it.customizations,
            special_instructions: it.special_instructions ?? null,
          })),
        );
      }
    },
    [user],
  );

  const addItem = useCallback(
    (
      food: FoodItem,
      quantity = 1,
      customizations: CartCustomization[] = [],
      specialInstructions?: string,
    ) => {
      if (food.availability_status !== "available") return;
      const key = makeItemKey(food.id, customizations, specialInstructions);

      setItems((prev) => {
        const existing = prev.find((i) => i.key === key);
        const next = existing
          ? prev.map((i) =>
              i.key === key ? { ...i, quantity: i.quantity + quantity } : i,
            )
          : [
              ...prev,
              {
                key,
                food_item_id: food.id,
                name: food.name,
                image_url: food.image_url,
                dietary_type: food.dietary_type,
                unit_price: Number(food.current_price),
                quantity,
                customizations,
                special_instructions: specialInstructions,
              },
            ];
        void syncCartToServer(next, orderType, couponCode);
        return next;
      });
    },
    [orderType, couponCode, syncCartToServer],
  );

  const updateQuantity = useCallback(
    (key: string, quantity: number) => {
      setItems((prev) => {
        const next =
          quantity <= 0
            ? prev.filter((i) => i.key !== key)
            : prev.map((i) => (i.key === key ? { ...i, quantity } : i));
        void syncCartToServer(next, orderType, couponCode);
        return next;
      });
    },
    [orderType, couponCode, syncCartToServer],
  );

  const removeItem = useCallback(
    (key: string) => {
      setItems((prev) => {
        const next = prev.filter((i) => i.key !== key);
        void syncCartToServer(next, orderType, couponCode);
        return next;
      });
    },
    [orderType, couponCode, syncCartToServer],
  );

  const clearCart = useCallback(() => {
    setItems([]);
    setCouponCode("");
    setDiscountAmount(0);
    void syncCartToServer([], orderType, "");
  }, [orderType, syncCartToServer]);

  const setCoupon = useCallback((code: string, discount: number) => {
    setCouponCode(code.toUpperCase());
    setDiscountAmount(discount);
  }, []);

  const clearCoupon = useCallback(() => {
    setCouponCode("");
    setDiscountAmount(0);
  }, []);

  const totals = useMemo(() => {
    const itemCount = items.reduce((acc, i) => acc + i.quantity, 0);
    const subtotal = items.reduce((acc, i) => {
      const custSum = i.customizations.reduce((s, c) => s + Number(c.additional_price), 0);
      return acc + (i.unit_price + custSum) * i.quantity;
    }, 0);
    const appliedDiscount = Math.min(discountAmount, subtotal);
    const taxable = Math.max(0, subtotal - appliedDiscount);
    const taxAmount = Number(((taxable * settings.tax_rate_percent) / 100).toFixed(2));
    const deliveryCharge =
      orderType === "delivery" && items.length > 0
        ? settings.free_delivery_above !== null && subtotal >= settings.free_delivery_above
          ? 0
          : Number(settings.delivery_charge)
        : 0;
    const totalAmount = Number(
      Math.max(0, taxable + taxAmount + deliveryCharge).toFixed(2),
    );
    return { itemCount, subtotal, taxAmount, deliveryCharge, totalAmount };
  }, [items, discountAmount, settings, orderType]);

  return (
    <CartContext.Provider
      value={{
        items,
        orderType,
        couponCode,
        discountAmount,
        setOrderType,
        setCoupon,
        clearCoupon,
        addItem,
        updateQuantity,
        removeItem,
        clearCart,
        ...totals,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used within CartProvider");
  return ctx;
}
