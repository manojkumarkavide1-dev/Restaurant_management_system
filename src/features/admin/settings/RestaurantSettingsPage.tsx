import React, { useEffect, useState } from "react";
import { Save, Upload } from "lucide-react";
import { toast } from "sonner";
import { useBranding } from "@/context/BrandingContext";
import { updateRestaurantSettings, uploadPublicAsset } from "@/services/api";
import type { RestaurantSettings } from "@/types/domain";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/controls";

export function RestaurantSettingsPage() {
  const { settings, refreshSettings } = useBranding();
  const [form, setForm] = useState<RestaurantSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [holidayDate, setHolidayDate] = useState("");
  const [holidayReason, setHolidayReason] = useState("");

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateRestaurantSettings({
        name: form.name,
        tagline: form.tagline,
        description: form.description,
        logo_url: form.logo_url,
        banner_url: form.banner_url,
        contact_number: form.contact_number,
        email: form.email,
        address: form.address,
        opening_time: form.opening_time,
        closing_time: form.closing_time,
        holidays: form.holidays,
        is_open: form.is_open,
        delivery_charge: Number(form.delivery_charge),
        free_delivery_above: form.free_delivery_above ? Number(form.free_delivery_above) : null,
        min_order_value: Number(form.min_order_value),
        prep_time_minutes: Number(form.prep_time_minutes),
        currency_code: form.currency_code,
        currency_symbol: form.currency_symbol,
        tax_rate_percent: Number(form.tax_rate_percent),
        timezone: form.timezone,
        theme_primary_color: form.theme_primary_color,
        theme_accent_color: form.theme_accent_color,
        social_links: form.social_links,
        auto_deduct_inventory: form.auto_deduct_inventory,
        auto_mark_out_of_stock: form.auto_mark_out_of_stock,
      });
      await refreshSettings();
      toast.success("Restaurant branding & settings updated across entire application");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Restaurant Settings &amp; Dynamic Branding</h1>
          <p className="text-xs text-muted-foreground">
            Customize restaurant name, logo, banner, colors, hours, delivery charges, and tax without editing source code.
          </p>
        </div>
        <Button type="submit" disabled={saving}>
          <Save className="mr-1.5 h-4 w-4" />
          {saving ? "Saving..." : "Save Changes"}
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Identity &amp; Media</CardTitle>
            <CardDescription>Logo, banner, name, and welcome tagline.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div>
              <Label>Restaurant Name</Label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div>
              <Label>Welcome Tagline</Label>
              <Input value={form.tagline} onChange={(e) => setForm({ ...form, tagline: e.target.value })} />
            </div>
            <div>
              <Label>Description</Label>
              <Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </div>

            <div>
              <Label>Restaurant Logo</Label>
              <div className="mt-1 flex items-center gap-3">
                {form.logo_url && (
                  <img src={form.logo_url} alt="Logo" className="h-12 w-12 rounded-lg object-cover border" />
                )}
                <Input
                  placeholder="Logo URL"
                  value={form.logo_url ?? ""}
                  onChange={(e) => setForm({ ...form, logo_url: e.target.value })}
                />
                <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border px-3 py-2 text-xs hover:bg-muted">
                  <Upload className="h-3.5 w-3.5" />
                  {uploadingLogo ? "..." : "Upload"}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      setUploadingLogo(true);
                      try {
                        const url = await uploadPublicAsset("branding", f, "logos");
                        setForm({ ...form, logo_url: url });
                        toast.success("Logo uploaded");
                      } catch (err) {
                        toast.error((err as Error).message);
                      } finally {
                        setUploadingLogo(false);
                      }
                    }}
                  />
                </label>
              </div>
            </div>

            <div>
              <Label>Homepage Banner Image</Label>
              <div className="mt-1 flex items-center gap-3">
                <Input
                  placeholder="Banner URL"
                  value={form.banner_url ?? ""}
                  onChange={(e) => setForm({ ...form, banner_url: e.target.value })}
                />
                <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border px-3 py-2 text-xs hover:bg-muted">
                  <Upload className="h-3.5 w-3.5" />
                  {uploadingBanner ? "..." : "Upload"}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      setUploadingBanner(true);
                      try {
                        const url = await uploadPublicAsset("branding", f, "banners");
                        setForm({ ...form, banner_url: url });
                        toast.success("Banner uploaded");
                      } catch (err) {
                        toast.error((err as Error).message);
                      } finally {
                        setUploadingBanner(false);
                      }
                    }}
                  />
                </label>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2">
              <div>
                <Label>Primary Theme Color</Label>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    type="color"
                    value={form.theme_primary_color}
                    onChange={(e) => setForm({ ...form, theme_primary_color: e.target.value })}
                    className="h-9 w-12 rounded border"
                  />
                  <Input
                    value={form.theme_primary_color}
                    onChange={(e) => setForm({ ...form, theme_primary_color: e.target.value })}
                  />
                </div>
              </div>
              <div>
                <Label>Accent Color</Label>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    type="color"
                    value={form.theme_accent_color}
                    onChange={(e) => setForm({ ...form, theme_accent_color: e.target.value })}
                    className="h-9 w-12 rounded border"
                  />
                  <Input
                    value={form.theme_accent_color}
                    onChange={(e) => setForm({ ...form, theme_accent_color: e.target.value })}
                  />
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Contact, Address &amp; Hours</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex items-center justify-between rounded-lg border p-3">
                <div>
                  <div className="font-semibold">Restaurant Open Status</div>
                  <div className="text-xs text-muted-foreground">Accepting online orders</div>
                </div>
                <Switch checked={form.is_open} onCheckedChange={(v) => setForm({ ...form, is_open: v })} />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Contact Number</Label>
                  <Input value={form.contact_number} onChange={(e) => setForm({ ...form, contact_number: e.target.value })} />
                </div>
                <div>
                  <Label>Email Address</Label>
                  <Input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
                </div>
              </div>
              <div>
                <Label>Restaurant Physical Address</Label>
                <Textarea value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Opening Time</Label>
                  <Input type="time" value={form.opening_time} onChange={(e) => setForm({ ...form, opening_time: e.target.value })} />
                </div>
                <div>
                  <Label>Closing Time</Label>
                  <Input type="time" value={form.closing_time} onChange={(e) => setForm({ ...form, closing_time: e.target.value })} />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Charges, Tax, Currency &amp; Automation</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <Label>Currency Code</Label>
                  <Input value={form.currency_code} onChange={(e) => setForm({ ...form, currency_code: e.target.value })} />
                </div>
                <div>
                  <Label>Symbol</Label>
                  <Input value={form.currency_symbol} onChange={(e) => setForm({ ...form, currency_symbol: e.target.value })} />
                </div>
                <div>
                  <Label>Tax Rate (%)</Label>
                  <Input type="number" step="0.1" value={form.tax_rate_percent} onChange={(e) => setForm({ ...form, tax_rate_percent: Number(e.target.value) })} />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <Label>Delivery Fee</Label>
                  <Input type="number" step="0.01" value={form.delivery_charge} onChange={(e) => setForm({ ...form, delivery_charge: Number(e.target.value) })} />
                </div>
                <div>
                  <Label>Free Above</Label>
                  <Input type="number" value={form.free_delivery_above ?? ""} onChange={(e) => setForm({ ...form, free_delivery_above: e.target.value ? Number(e.target.value) : null })} />
                </div>
                <div>
                  <Label>Min Order</Label>
                  <Input type="number" value={form.min_order_value} onChange={(e) => setForm({ ...form, min_order_value: Number(e.target.value) })} />
                </div>
              </div>

              <div className="flex items-center justify-between pt-1 text-xs">
                <span>Auto-deduct ingredient inventory on orders</span>
                <Switch checked={form.auto_deduct_inventory} onCheckedChange={(v) => setForm({ ...form, auto_deduct_inventory: v })} />
              </div>
              <div className="flex items-center justify-between text-xs">
                <span>Auto-mark dish Out of Stock when stock hits 0</span>
                <Switch checked={form.auto_mark_out_of_stock} onCheckedChange={(v) => setForm({ ...form, auto_mark_out_of_stock: v })} />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Scheduled Holidays</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="flex gap-2">
                <Input type="date" value={holidayDate} onChange={(e) => setHolidayDate(e.target.value)} />
                <Input placeholder="Holiday reason" value={holidayReason} onChange={(e) => setHolidayReason(e.target.value)} />
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    if (!holidayDate) return;
                    setForm({
                      ...form,
                      holidays: [...(form.holidays ?? []), { date: holidayDate, reason: holidayReason || "Closed" }],
                    });
                    setHolidayDate("");
                    setHolidayReason("");
                  }}
                >
                  Add
                </Button>
              </div>
              {(form.holidays ?? []).map((h, i) => (
                <div key={i} className="flex justify-between rounded border px-3 py-1.5">
                  <span>{h.date} — {h.reason}</span>
                  <button
                    type="button"
                    className="text-destructive"
                    onClick={() =>
                      setForm({ ...form, holidays: form.holidays.filter((_, idx) => idx !== i) })
                    }
                  >
                    Remove
                  </button>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </form>
  );
}
