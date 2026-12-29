import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ArrowRight, Clock, Flame, MapPin, Phone, Sparkles, Tag } from "lucide-react";
import { fetchActiveCoupons, fetchMenuItems } from "@/services/api";
import { useBranding } from "@/context/BrandingContext";
import { formatCurrency } from "@/utils/formatters";
import { MenuCatalog } from "@/features/customer/MenuCatalog";
import { VegIndicator } from "@/components/shared/StatusIndicators";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export function HomePage() {
  const { settings } = useBranding();

  const { data: items = [] } = useQuery({
    queryKey: ["food_items", "public"],
    queryFn: () => fetchMenuItems(false),
  });

  const { data: coupons = [] } = useQuery({
    queryKey: ["coupons", "active"],
    queryFn: fetchActiveCoupons,
  });

  const popularDishes = items.filter((i) => i.is_popular).slice(0, 4);
  const todaysSpecials = items.filter((i) => i.is_todays_special).slice(0, 4);

  return (
    <div className="space-y-12 pb-16">
      {/* Hero Banner */}
      <section className="relative overflow-hidden border-b bg-brand-charcoal text-white">
        {settings.banner_url && (
          <img
            src={settings.banner_url}
            alt={settings.name}
            className="absolute inset-0 h-full w-full object-cover opacity-35"
          />
        )}
        <div className="relative container grid gap-8 py-14 md:grid-cols-12 md:py-20">
          <div className="space-y-5 md:col-span-8">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={settings.is_open ? "success" : "destructive"}>
                {settings.is_open ? "Open Now for Orders" : "Currently Closed"}
              </Badge>
              <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-0.5 text-xs">
                <Clock className="h-3.5 w-3.5" /> {settings.opening_time} – {settings.closing_time}
              </span>
            </div>

            <h1 className="text-3xl font-extrabold tracking-tight sm:text-5xl">
              {settings.name}
            </h1>
            <p className="max-w-2xl text-base text-white/90 sm:text-lg">
              {settings.tagline}
            </p>

            <div className="flex flex-wrap gap-3 pt-2">
              <Button size="lg" asChild>
                <Link to="/menu" className="gap-2">
                  Order Now <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button size="lg" variant="secondary" asChild>
                <Link to="/orders">Track Active Order</Link>
              </Button>
            </div>
          </div>

          <Card className="border-white/15 bg-black/45 text-white backdrop-blur md:col-span-4">
            <CardContent className="space-y-3 p-5 text-sm">
              <div className="font-semibold text-amber-300">Restaurant Info</div>
              <p className="flex items-start gap-2 text-xs text-white/85">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <span>{settings.address}</span>
              </p>
              <p className="flex items-center gap-2 text-xs text-white/85">
                <Phone className="h-4 w-4 shrink-0 text-amber-400" />
                <span>{settings.contact_number}</span>
              </p>
              <div className="border-t border-white/15 pt-3 text-xs text-white/80">
                Est. prep time: <strong>{settings.prep_time_minutes} mins</strong> • Min order{" "}
                <strong>
                  {formatCurrency(
                    settings.min_order_value,
                    settings.currency_symbol,
                    settings.currency_code,
                  )}
                </strong>
              </div>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Special Offers Banner */}
      {coupons.length > 0 && (
        <section className="container">
          <div className="mb-4 flex items-center gap-2">
            <Tag className="h-5 w-5 text-primary" />
            <h2 className="text-xl font-bold">Special Offers &amp; Promo Codes</h2>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {coupons.slice(0, 3).map((c) => (
              <Card key={c.id} className="border-dashed border-primary/40 bg-accent/35">
                <CardContent className="flex items-center justify-between p-4">
                  <div>
                    <div className="font-bold text-primary">{c.code}</div>
                    <div className="text-sm font-medium">{c.title}</div>
                    {c.description && (
                      <div className="text-xs text-muted-foreground">{c.description}</div>
                    )}
                  </div>
                  <Badge variant="outline">
                    {c.discount_type === "percentage"
                      ? `${c.discount_value}% OFF`
                      : `${settings.currency_symbol}${c.discount_value} OFF`}
                  </Badge>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      )}

      {/* Today's Specials & Popular Dishes */}
      {(todaysSpecials.length > 0 || popularDishes.length > 0) && (
        <section className="container grid gap-8 lg:grid-cols-2">
          {todaysSpecials.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-primary" />
                <h2 className="text-xl font-bold">Today&apos;s Specials</h2>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {todaysSpecials.map((dish) => (
                  <Card key={dish.id} className="overflow-hidden">
                    <CardContent className="flex items-center gap-3 p-3">
                      <img
                        src={dish.image_url || ""}
                        alt={dish.name}
                        className="h-16 w-16 rounded-lg object-cover bg-muted shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <VegIndicator type={dish.dietary_type} />
                          <span className="truncate text-sm font-semibold">{dish.name}</span>
                        </div>
                        {dish.food_categories?.name && (
                          <div className="mt-1">
                            <span className="inline-block rounded bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-secondary-foreground">
                              {dish.food_categories.name}
                            </span>
                          </div>
                        )}
                        <div className="mt-1 text-sm font-bold text-primary">
                          {formatCurrency(
                            dish.current_price,
                            settings.currency_symbol,
                            settings.currency_code,
                          )}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          )}

          {popularDishes.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <Flame className="h-5 w-5 text-primary" />
                <h2 className="text-xl font-bold">Best-Selling &amp; Popular</h2>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {popularDishes.map((dish) => (
                  <Card key={dish.id} className="overflow-hidden">
                    <CardContent className="flex items-center gap-3 p-3">
                      <img
                        src={dish.image_url || ""}
                        alt={dish.name}
                        className="h-16 w-16 rounded-lg object-cover bg-muted shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <VegIndicator type={dish.dietary_type} />
                          <span className="truncate text-sm font-semibold">{dish.name}</span>
                        </div>
                        {dish.food_categories?.name && (
                          <div className="mt-1">
                            <span className="inline-block rounded bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-secondary-foreground">
                              {dish.food_categories.name}
                            </span>
                          </div>
                        )}
                        <div className="mt-1 text-sm font-bold text-primary">
                          {formatCurrency(
                            dish.current_price,
                            settings.currency_symbol,
                            settings.currency_code,
                          )}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Full Live Menu with Veg/Non-Veg & Category Filters */}
      <div className="container">
        <MenuCatalog />
      </div>
    </div>
  );
}
