import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { demoStore } from "@/services/demoStore";
import { isSupabaseConfigured, supabase } from "@/services/supabase";
import type { RestaurantSettings } from "@/types/domain";

const DEFAULT_SETTINGS: RestaurantSettings = {
  id: 1,
  restaurant_id: null,
  name: "Spice & Ember Kitchen",
  tagline: "Handcrafted Indian, Biryani & Wok Classics — Fresh to Your Table or Door.",
  description:
    "Modern family restaurant serving authentic starters, biryanis, curries, Indo-Chinese specialties, desserts, and artisanal beverages.",
  logo_url: null,
  banner_url:
    "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1600&q=80",
  contact_number: "+91 98765 43210",
  email: "orders@spiceandember.in",
  address: "42 Residency Road, Ashok Nagar, Bengaluru 560025",
  opening_time: "09:00",
  closing_time: "23:00",
  opening_hours: {
    monday: { open: "09:00", close: "23:00", closed: false },
    tuesday: { open: "09:00", close: "23:00", closed: false },
    wednesday: { open: "09:00", close: "23:00", closed: false },
    thursday: { open: "09:00", close: "23:00", closed: false },
    friday: { open: "09:00", close: "23:30", closed: false },
    saturday: { open: "09:00", close: "23:30", closed: false },
    sunday: { open: "09:00", close: "23:30", closed: false },
  },
  holidays: [],
  is_open: true,
  delivery_charge: 40,
  free_delivery_above: 499,
  min_order_value: 100,
  prep_time_minutes: 25,
  currency_code: "INR",
  currency_symbol: "₹",
  tax_rate_percent: 5,
  timezone: "Asia/Kolkata",
  theme_primary_color: "#D95D24",
  theme_accent_color: "#B91C1C",
  social_links: {},
  auto_deduct_inventory: true,
  auto_mark_out_of_stock: true,
  updated_at: new Date().toISOString(),
};

function hexToHslString(hex: string): string | null {
  const clean = hex.replace("#", "").trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      case b:
        h = (r - g) / d + 4;
        break;
    }
    h /= 6;
  }
  return `${Math.round(h * 360)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
}

interface BrandingContextValue {
  settings: RestaurantSettings;
  loading: boolean;
  refreshSettings: () => Promise<void>;
}

const BrandingContext = createContext<BrandingContextValue>({
  settings: DEFAULT_SETTINGS,
  loading: false,
  refreshSettings: async () => {},
});

export function BrandingProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<RestaurantSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);

  const applyTheme = useCallback((s: RestaurantSettings) => {
    document.title = `${s.name} — Order Food & Manage`;
    const root = document.documentElement;
    root.style.setProperty("--brand-primary", s.theme_primary_color);
    root.style.setProperty("--brand-accent", s.theme_accent_color);
    const primaryHsl = hexToHslString(s.theme_primary_color);
    if (primaryHsl) {
      root.style.setProperty("--primary", primaryHsl);
      root.style.setProperty("--ring", primaryHsl);
    }
  }, []);

  const fetchSettings = useCallback(async () => {
    if (!isSupabaseConfigured) {
      const merged = demoStore.settings ?? DEFAULT_SETTINGS;
      demoStore.settings = merged;
      setSettings(merged);
      applyTheme(merged);
      setLoading(false);
      return;
    }
    const { data, error } = await supabase
      .from("restaurant_settings")
      .select("*")
      .eq("id", 1)
      .maybeSingle();

    if (!error && data) {
      const merged = { ...DEFAULT_SETTINGS, ...data } as RestaurantSettings;
      setSettings(merged);
      applyTheme(merged);
    } else {
      applyTheme(DEFAULT_SETTINGS);
    }
    setLoading(false);
  }, [applyTheme]);

  useEffect(() => {
    fetchSettings();
    if (!isSupabaseConfigured) return;

    const channel = supabase
      .channel("branding-settings-sync")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "restaurant_settings" },
        () => {
          fetchSettings();
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [fetchSettings]);

  return (
    <BrandingContext.Provider value={{ settings, loading, refreshSettings: fetchSettings }}>
      {children}
    </BrandingContext.Provider>
  );
}

export function useBranding() {
  return useContext(BrandingContext);
}
